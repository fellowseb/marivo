import type { AppRouterOutput } from "@marivo/api";
import { assertUnreachable } from "@marivo/utils";
import type {
  CueLineContent,
  FreeTextLineContent,
  HeadingLineContent,
  Line,
  LineContent,
  LineEditableContent,
} from "./script.models";
import { buildScriptOutline, isLineEditableContentSameAsPrevious } from "./script.utils";
import { logger } from "../../lib/logger";

export interface LineContents {
  sharedDrafts: string[];
  versions: string[];
}

export interface ScriptState {
  readonly lastModifiedDate: Date;
  readonly remoteLastModifiedDate: Date;
  readonly lines: Map<string, Line>;
  readonly lineContents: Map<string, LineContent>;
  readonly linesOrder: string[];
  readonly characters: { [id: string]: string };
  readonly checksums: Map<string, string>;
  readonly scriptChecksum: string | null;
  readonly lineToContents: Map<string, LineContents>;
  readonly outline: { lineId: string; heading: string; headingLevel: number }[];
}

export type ScriptAction =
  | {
      type: "RESET";
      payload: ScriptState;
    }
  | {
      type: "PROCESS_LATEST_CHANGES_PAYLOAD";
      payload: AppRouterOutput["script"]["latestChanges"];
    }
  | {
      type: "INSERT_HEADING_LINE";
      id: string;
      lastModifiedDate: Date;
      pos: number;
      level: number;
    }
  | {
      type: "INSERT_CUE_LINE";
      id: string;
      lastModifiedDate: Date;
      pos: number;
      characterId?: string;
      /** set when the cue line references a newly created character */
      newCharacterName?: string;
    }
  | {
      type: "INSERT_FREETEXT_LINE";
      id: string;
      lastModifiedDate: Date;
      pos: number;
      init: string;
    }
  | {
      type: "INIT_DRAFT";
      lastModifiedDate: Date;
      content: LineContent;
      text?: string;
      deleted?: boolean;
    }
  | {
      type: "UNDO_INIT_DRAFT";
      lineId: string;
      lastModifiedDate: Date;
    }
  | {
      type: "EDIT" | "UNDO_EDIT";
      id: string;
      lastModifiedDate: Date;
      content: LineEditableContent;
    }
  | {
      type: "EDIT_LINE";
      id: string;
      lastModifiedDate: Date;
      text: string;
    }
  | {
      type: "UNDO_EDIT_LINE";
      id: string;
      lineLastModifiedDate: Date;
      lastModifiedDate: Date;
      text: string;
    }
  | {
      type: "REMOVE_LINES";
      ids: string[];
    }
  | {
      type: "UNDO_INSERT_CUE_LINE" | "UNDO_INSERT_HEADING_LINE" | "UNDO_INSERT_FREETEXT_LINE";
      id: string;
      lastModifiedDate: Date;
    }
  | {
      type: "DISCARD_CHANGES";
      id: string;
      lastModifiedDate: Date;
    }
  | {
      type: "UNDO_DISCARD_CHANGES";
      id: string;
      lastModifiedDate: Date;
      content: LineContent;
    }
  | {
      type: "SAVE_CHANGES";
      id: string;
    }
  | {
      type: "SAVE_CHANGES_AS_NEW_VERSION";
      id: string;
      contentId: string;
    }
  | {
      type: "SAVE_CHANGES_AS_SHARED_DRAFT";
      id: string;
      contentId: string;
    }
  | {
      type: "DELETE_SHARED_DRAFT" | "DELETE_PREVIOUS_VERSION";
      id: string;
      contentId: string;
    }
  | {
      type: "APPLY_SHARED_DRAFT_AS_NEW_VERSION";
      id: string;
      contentId: string;
      sharedDraft: LineContent;
      lastModifiedDate: Date;
    }
  | {
      type: "APPLY_PREVIOUS_VERSION_AS_NEW_VERSION";
      id: string;
      contentId: string;
      previousVersion: LineContent;
      lastModifiedDate: Date;
    };

export function reducer(state: ScriptState, action: ScriptAction): ScriptState {
  logger.debug("script state action", { action: action.type });
  switch (action.type) {
    case "PROCESS_LATEST_CHANGES_PAYLOAD": {
      // Ignore stale/out-of-order poll responses: never move backwards in time
      if (action.payload.lastModifiedDate.getTime() < state.remoteLastModifiedDate.getTime()) {
        return state;
      }
      const lineToContents = new Map(state.lineToContents);
      const [lines, lineContents] = action.payload.diffs.reduce(
        ([accLines, accLineContents], curr) => {
          if ("lineType" in curr) {
            if (curr.change.type === "line_create") {
              accLines.set(curr.id, {
                id: curr.id,
                lastModifiedDate: curr.lastModifiedDate,
                type: curr.lineType,
              } satisfies Line);
              // Don't clobber local refs if the line was created locally first
              if (!lineToContents.has(curr.id)) {
                lineToContents.set(curr.id, {
                  sharedDrafts: [],
                  versions: [],
                });
              }
            } else {
              assertUnreachable(curr.change.type);
            }
          } else {
            let m = lineToContents.get(curr.lineId);
            if (!m) {
              m = {
                sharedDrafts: [],
                versions: [],
              };
              logger.warn("unexpected case");
            }
            if (curr.change.type === "content_delete") {
              // Soft-deleted on the server: drop the content and every reference to it
              // so it is never selected as display content (it has no text).
              if (curr.type === "draft") {
                // Only clear the draft slot if the delete is not older than the
                // current local draft (avoids wiping fresh local edits)
                const existing = accLineContents.get(curr.lineId);
                if (
                  !existing ||
                  existing.lastModifiedDate.getTime() <= curr.lastModifiedDate.getTime()
                ) {
                  accLineContents.delete(curr.lineId);
                }
              } else {
                accLineContents.delete(curr.id);
                if (curr.type === "shared_draft") {
                  m.sharedDrafts = m.sharedDrafts.filter((contentId) => contentId !== curr.id);
                } else if (curr.version) {
                  m.versions[curr.version] = "";
                } else {
                  m.versions = m.versions.filter((contentId) => contentId !== curr.id);
                }
              }
            } else if (curr.change.type === "content_create_update") {
              const content = {
                id: curr.id,
                lineId: curr.lineId,
                type: curr.type,
                version: curr.version,
                lastModifiedDate: curr.lastModifiedDate,
                authorUsername: curr.authorUsername,
                ...curr.change.content,
              } satisfies LineContent;
              if (curr.type === "shared_draft") {
                // Idempotent: the same diff can be delivered twice (replayed poll)
                if (!m.sharedDrafts.includes(curr.id)) {
                  m.sharedDrafts.push(curr.id);
                }
                accLineContents.set(curr.id, content);
              } else if (curr.type === "saved_version") {
                if (!curr.version) {
                  logger.warn("unexpected empty version");
                }
                m.versions[curr.version ?? 1] = curr.id;
                accLineContents.set(curr.id, content);
              } else {
                // Draft rows are per-user on the server (row id is a uuid);
                // they live in the draft slot keyed by line id. Never let an
                // older server row clobber a newer local draft.
                const existing = accLineContents.get(curr.lineId);
                if (
                  !existing ||
                  existing.lastModifiedDate.getTime() <= curr.lastModifiedDate.getTime()
                ) {
                  accLineContents.set(curr.lineId, { ...content, id: curr.lineId });
                }
              }
            } else {
              assertUnreachable(curr.change);
            }
            lineToContents.set(curr.lineId, m);
          }
          return [accLines, accLineContents];
        },
        [new Map(state.lines), new Map(state.lineContents)],
      );
      const remoteLastModifiedDate = action.payload.lastModifiedDate;
      // TODO: compare linesOrder
      // TODO: compare characters
      // TODO: recompute checksum
      const linesOrder = action.payload.linesOrder;
      return {
        lineToContents,
        remoteLastModifiedDate,
        lastModifiedDate: state.lastModifiedDate,
        lines,
        lineContents,
        linesOrder,
        characters: action.payload.characters ?? {},
        checksums: state?.checksums ?? new Map(),
        scriptChecksum: state?.scriptChecksum ?? null,
        outline: buildScriptOutline(linesOrder, lines, lineContents, lineToContents),
      };
    }
    case "INSERT_HEADING_LINE": {
      const lines = new Map(state.lines);
      const lineContents = new Map(state.lineContents);
      const lineToContents = new Map(state.lineToContents);
      const { id, lastModifiedDate } = action;
      lines.set(id, {
        type: "heading",
        lastModifiedDate,
        id,
      } satisfies Line);
      const headingLevel = action.level ?? 1;
      const text =
        headingLevel === 0
          ? "Title"
          : headingLevel === 1
            ? "Act"
            : headingLevel === 2
              ? "Scene"
              : "Heading";
      lineContents.set(id, {
        lineType: "heading",
        type: "draft",
        lastModifiedDate,
        text,
        version: 0,
        headingLevel: action.level ?? 1,
        id,
        lineId: id,
      } satisfies HeadingLineContent);
      const linesOrder = [
        ...state.linesOrder.slice(0, action.pos),
        id,
        ...state.linesOrder.slice(action.pos),
      ];
      lineToContents.set(id, {
        sharedDrafts: [],
        versions: [],
      });
      return {
        ...state,
        lastModifiedDate,
        lines,
        lineContents,
        lineToContents,
        linesOrder,
        outline: buildScriptOutline(linesOrder, lines, lineContents, lineToContents),
      };
    }
    case "INSERT_CUE_LINE": {
      const lines = new Map(state.lines);
      const lineContents = new Map(state.lineContents);
      const lineToContents = new Map(state.lineToContents);
      const { id, lastModifiedDate } = action;
      lines.set(id, {
        lastModifiedDate,
        id,
        type: "chartext",
      } satisfies Line);
      lineContents.set(id, {
        lineId: id,
        type: "draft",
        lineType: "chartext",
        lastModifiedDate,
        text: "",
        characters: action.characterId !== undefined ? [action.characterId] : [],
        version: 0,
        id,
      } satisfies CueLineContent);
      const linesOrder = [
        ...state.linesOrder.slice(0, action.pos),
        id,
        ...state.linesOrder.slice(action.pos),
      ];
      lineToContents.set(id, {
        sharedDrafts: [],
        versions: [],
      });
      return {
        ...state,
        lastModifiedDate,
        lines,
        lineContents,
        lineToContents,
        linesOrder,
        ...(action.characterId !== undefined && action.newCharacterName !== undefined
          ? { characters: { ...state.characters, [action.characterId]: action.newCharacterName } }
          : {}),
      };
    }
    case "INSERT_FREETEXT_LINE": {
      const lines = new Map(state.lines);
      const lineContents = new Map(state.lineContents);
      const lineToContents = new Map(state.lineToContents);
      const { id, lastModifiedDate } = action;
      lines.set(id, {
        type: "freetext",
        lastModifiedDate,
        id,
      } satisfies Line);
      lineContents.set(id, {
        lineId: id,
        lineType: "freetext",
        type: "draft",
        lastModifiedDate,
        text: action.init,
        version: 0,
        id,
      } satisfies FreeTextLineContent);
      const linesOrder = [
        ...state.linesOrder.slice(0, action.pos),
        id,
        ...state.linesOrder.slice(action.pos),
      ];
      lineToContents.set(id, {
        sharedDrafts: [],
        versions: [],
      });
      return {
        ...state,
        lastModifiedDate,
        lines,
        lineContents,
        lineToContents,
        linesOrder,
      };
    }
    case "UNDO_INSERT_CUE_LINE":
    case "UNDO_INSERT_HEADING_LINE":
    case "UNDO_INSERT_FREETEXT_LINE": {
      const lines = new Map(state.lines);
      const lineContents = new Map(state.lineContents);
      const lineToContents = new Map(state.lineToContents);
      const linesOrder = [...state.linesOrder];
      const { id, lastModifiedDate } = action;
      lines.delete(id);
      lineContents.delete(id);
      lineToContents.delete(id);
      const idx = linesOrder.findIndex((s) => s === id);
      if (idx >= 0) {
        linesOrder.splice(idx, 1);
      }
      return {
        ...state,
        lastModifiedDate,
        lines,
        linesOrder,
        lineContents,
        lineToContents,
        outline: buildScriptOutline(linesOrder, lines, lineContents, lineToContents),
      };
    }
    case "EDIT":
    case "UNDO_EDIT": {
      const { id, content, lastModifiedDate } = action;
      // Get latest version
      const contents = state.lineToContents.get(id);
      if (!contents) {
        logger.error("line id not found, unable to edit", { lineId: id });
        return state;
      }
      const versions = contents.versions.slice().reverse().filter(Boolean);
      const latestVersionContent =
        versions.length && versions[0] ? state.lineContents.get(versions[0]) : undefined;
      if (
        latestVersionContent &&
        isLineEditableContentSameAsPrevious(content, latestVersionContent)
      ) {
        // Case 1: text === latestVersion.text, discard changes
        const lineContents = new Map(state.lineContents);
        lineContents.delete(id);
        return {
          ...state,
          lineContents,
          outline: buildScriptOutline(
            state.linesOrder,
            state.lines,
            lineContents,
            state.lineToContents,
          ),
        };
      } else {
        // Case 2: text !== latestVersion.text, set draft content
        const lineContents = new Map(state.lineContents);
        const draftId = id;
        lineContents.set(draftId, {
          ...content,
          type: "draft",
          lineId: id,
          id: draftId,
          lastModifiedDate,
          version: null,
        } satisfies LineContent);
        return {
          ...state,
          lastModifiedDate,
          lineContents,
          outline: buildScriptOutline(
            state.linesOrder,
            state.lines,
            lineContents,
            state.lineToContents,
          ),
        };
      }
    }
    case "INIT_DRAFT": {
      const { content, lastModifiedDate, text, deleted } = action;
      const lineContents = new Map(state.lineContents);
      const draftId = content.lineId;
      lineContents.set(draftId, {
        ...content,
        type: "draft",
        lineId: content.lineId,
        id: draftId,
        ...(text ? { text } : {}),
        ...(deleted ? { deleted } : { deleted: false }),
        lastModifiedDate,
      } satisfies LineContent);
      return {
        ...state,
        lastModifiedDate,
        lineContents,
        outline: buildScriptOutline(
          state.linesOrder,
          state.lines,
          lineContents,
          state.lineToContents,
        ),
      };
    }
    case "UNDO_INIT_DRAFT": {
      const lineContents = new Map(state.lineContents);
      lineContents.delete(action.lineId);
      return {
        ...state,
        lineContents,
        lastModifiedDate: action.lastModifiedDate,
        outline: buildScriptOutline(
          state.linesOrder,
          state.lines,
          lineContents,
          state.lineToContents,
        ),
      };
    }
    case "EDIT_LINE": {
      const { id, lastModifiedDate } = action;
      if (!state.lineContents.has(id)) {
        return state;
      }
      const lineContents = new Map(state.lineContents);
      const existingLineContent = lineContents.get(id);
      if (!existingLineContent || existingLineContent.type !== "draft") {
        logger.warn("unexpected line type");
        return state;
      }
      lineContents.set(id, {
        ...existingLineContent,
        text: action.text,
        lastModifiedDate,
      } satisfies LineContent);
      return {
        ...state,
        lastModifiedDate,
        lineContents,
        outline: buildScriptOutline(
          state.linesOrder,
          state.lines,
          lineContents,
          state.lineToContents,
        ),
      };
    }
    case "UNDO_EDIT_LINE": {
      const { id, lastModifiedDate, lineLastModifiedDate } = action;
      if (!state.lineContents.has(id)) {
        return state;
      }
      const lineContents = new Map(state.lineContents);
      const existingLineContent = lineContents.get(id);
      if (!existingLineContent || existingLineContent.type !== "draft") {
        logger.warn("unexpected line type");
        return state;
      }
      lineContents.set(id, {
        ...existingLineContent,
        text: action.text,
        lastModifiedDate: lineLastModifiedDate,
      } satisfies LineContent);
      return {
        ...state,
        lastModifiedDate,
        lineContents,
        outline: buildScriptOutline(
          state.linesOrder,
          state.lines,
          lineContents,
          state.lineToContents,
        ),
      };
    }
    case "REMOVE_LINES": {
      // const lines = new Map(state.lines);
      // const linesOrder = [...state.linesOrder];
      // action.ids.forEach((id) => {
      //   lines.delete(id);
      //   const idx = linesOrder.findIndex((s) => s === id);
      //   if (idx >= 0) {
      //     linesOrder.splice(idx, 1);
      //   }
      // });
      // const lastModifiedDate = new Date(Date.now());
      // return {
      //   lastModifiedDate,
      //   remoteLastModifiedDate: state.remoteLastModifiedDate,
      //   lines,
      //   linesOrder,
      //   characters: state.characters,
      //   checksums: state.checksums, // TODO recompute
      //   scriptChecksum: state.scriptChecksum, // TODO recompute
      // };
      return state;
    }
    case "DISCARD_CHANGES": {
      const { id, lastModifiedDate } = action;
      const lineContents = new Map(state.lineContents);
      lineContents.delete(id);
      return {
        ...state,
        lastModifiedDate,
        lineContents,
        outline: buildScriptOutline(
          state.linesOrder,
          state.lines,
          lineContents,
          state.lineToContents,
        ),
      };
    }
    case "UNDO_DISCARD_CHANGES": {
      const { id, content, lastModifiedDate } = action;
      const lineContents = new Map(state.lineContents);
      lineContents.set(id, content);
      return {
        ...state,
        lastModifiedDate,
        lineContents,
        outline: buildScriptOutline(
          state.linesOrder,
          state.lines,
          lineContents,
          state.lineToContents,
        ),
      };
    }
    case "SAVE_CHANGES_AS_SHARED_DRAFT": {
      const { id, contentId } = action;
      const content = state.lineContents.get(id);
      if (!content) {
        logger.warn("unexpected state during SAVE_CHANGES_AS_SHARED_DRAFT");
        return state;
      }
      const lineContents = new Map(state.lineContents);
      lineContents.set(contentId, {
        ...content,
        type: "shared_draft",
        id: contentId,
        lineId: id,
        version: null,
      } satisfies LineContent);
      lineContents.delete(id);
      const lineToContents = new Map(state.lineToContents);
      const lineToContentsEntry = lineToContents.get(id);
      lineToContents.set(id, {
        sharedDrafts: [...(lineToContentsEntry?.sharedDrafts ?? []), contentId],
        versions: lineToContentsEntry?.versions ?? [],
      });
      return {
        ...state,
        lineContents,
        lineToContents,
        outline: buildScriptOutline(state.linesOrder, state.lines, lineContents, lineToContents),
      };
    }
    case "SAVE_CHANGES_AS_NEW_VERSION": {
      const { id, contentId } = action;
      const content = state.lineContents.get(id);
      const contents = state.lineToContents.get(id);
      const newVersionNumber =
        contents && contents.versions.length
          ? (state.lineContents.get(contents.versions.slice().reverse().find(Boolean) ?? "")
              ?.version ?? 0) + 1
          : 1;
      if (!content) {
        logger.warn("unexpected state during SAVE_CHANGES_AS_NEW_VERSION");
        return state;
      }
      const lineContents = new Map(state.lineContents);
      lineContents.set(contentId, {
        ...content,
        type: "saved_version",
        id: contentId,
        lineId: id,
        version: newVersionNumber,
      } satisfies LineContent);
      lineContents.delete(id);
      const lineToContents = new Map(state.lineToContents);
      const lineToContentsEntry = lineToContents.get(id);
      const newVersions = [...(lineToContentsEntry?.versions ?? [])];
      newVersions[newVersionNumber] = contentId;
      lineToContents.set(id, {
        sharedDrafts: [...(lineToContentsEntry?.sharedDrafts ?? [])],
        versions: newVersions,
      });
      return {
        ...state,
        lineContents,
        lineToContents,
        outline: buildScriptOutline(state.linesOrder, state.lines, lineContents, lineToContents),
      };
    }
    case "SAVE_CHANGES": {
      const { id } = action;
      const content = state.lineContents.get(id);
      const contents = state.lineToContents.get(id);
      const versionnedContent =
        contents && contents.versions.length
          ? state.lineContents.get(contents.versions.slice().reverse().find(Boolean) ?? "")
          : undefined;
      if (!content || !versionnedContent) {
        logger.warn("unexpected state during SAVE_CHANGES");
        return state;
      }
      const lineContents = new Map(state.lineContents);
      lineContents.set(versionnedContent.id, {
        ...content,
        type: "saved_version",
        id: versionnedContent.id,
        lineId: versionnedContent.lineId,
        version: versionnedContent.version,
      } satisfies LineContent);
      lineContents.delete(id);
      return {
        ...state,
        lineContents,
        outline: buildScriptOutline(
          state.linesOrder,
          state.lines,
          lineContents,
          state.lineToContents,
        ),
      };
    }
    case "DELETE_PREVIOUS_VERSION": {
      const { id, contentId: contentIdToDelete } = action;
      const lineContents = new Map(state.lineContents);
      const lineToContents = new Map(state.lineToContents);
      lineContents.delete(contentIdToDelete);
      const lineToContentsEntry = lineToContents.get(id);
      const newVersions =
        lineToContentsEntry?.versions.filter((contentId) => contentId !== contentIdToDelete) ?? [];
      lineToContents.set(id, {
        versions: newVersions,
        sharedDrafts: [...(lineToContentsEntry?.sharedDrafts ?? [])],
      });
      return {
        ...state,
        lineToContents,
        lineContents,
      };
    }
    case "DELETE_SHARED_DRAFT": {
      const { id, contentId: contentIdToDelete } = action;
      const lineContents = new Map(state.lineContents);
      const lineToContents = new Map(state.lineToContents);
      lineContents.delete(contentIdToDelete);
      const lineToContentsEntry = lineToContents.get(id);
      const newSharedDrafts =
        lineToContentsEntry?.sharedDrafts.filter((contentId) => contentId !== contentIdToDelete) ??
        [];
      lineToContents.set(id, {
        sharedDrafts: newSharedDrafts,
        versions: [...(lineToContentsEntry?.versions ?? [])],
      });
      return {
        ...state,
        lineToContents,
        lineContents,
      };
    }
    case "APPLY_PREVIOUS_VERSION_AS_NEW_VERSION": {
      const { id, contentId, previousVersion, lastModifiedDate } = action;
      const contents = state.lineToContents.get(id);
      const lineContents = new Map(state.lineContents);
      const lineToContents = new Map(state.lineToContents);
      const newVersionNumber =
        contents && contents.versions.length
          ? (state.lineContents.get(contents.versions.slice().reverse().find(Boolean) ?? "")
              ?.version ?? 0) + 1
          : 1;
      lineContents.set(contentId, {
        ...previousVersion,
        id: contentId,
        lastModifiedDate,
        type: "saved_version",
        version: newVersionNumber,
        lineId: id,
      } satisfies LineContent);
      const lineToContentsEntry = lineToContents.get(id);
      const newVersions = [...(lineToContentsEntry?.versions ?? []), contentId];
      lineToContents.set(id, {
        sharedDrafts: [...(lineToContentsEntry?.sharedDrafts ?? [])],
        versions: newVersions,
      });
      return {
        ...state,
        lineToContents,
        lineContents,
        outline: buildScriptOutline(state.linesOrder, state.lines, lineContents, lineToContents),
      };
    }
    case "APPLY_SHARED_DRAFT_AS_NEW_VERSION": {
      const { id, contentId, sharedDraft, lastModifiedDate } = action;
      const contents = state.lineToContents.get(id);
      const lineContents = new Map(state.lineContents);
      const lineToContents = new Map(state.lineToContents);
      const newVersionNumber =
        contents && contents.versions.length
          ? (state.lineContents.get(contents.versions.slice().reverse().find(Boolean) ?? "")
              ?.version ?? 0) + 1
          : 1;
      lineContents.set(contentId, {
        ...sharedDraft,
        id: contentId,
        lastModifiedDate,
        type: "saved_version",
        version: newVersionNumber,
        lineId: id,
      } satisfies LineContent);
      lineContents.delete(sharedDraft.id);
      const lineToContentsEntry = lineToContents.get(id);
      const newSharedDrafts =
        lineToContentsEntry?.sharedDrafts.filter((contentId) => contentId !== sharedDraft.id) ?? [];
      const newVersions = [...(lineToContentsEntry?.versions ?? []), contentId];
      lineToContents.set(id, {
        sharedDrafts: newSharedDrafts,
        versions: newVersions,
      });
      return {
        ...state,
        lineToContents,
        lineContents,
        outline: buildScriptOutline(state.linesOrder, state.lines, lineContents, lineToContents),
      };
    }
    case "RESET":
      return action.payload;
    default:
      assertUnreachable(action);
  }
}
