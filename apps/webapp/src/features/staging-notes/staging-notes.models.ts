import type { AppRouterOutput } from "@marivo/api";

export type NotesMenuEntry = AppRouterOutput["stagingNotes"]["listPages"]["pages"][number];
export type NotesPage = AppRouterOutput["stagingNotes"]["getPage"]["page"];
export type EditorJsDocument = NotesPage["content"];

export interface NotesTreeNode extends NotesMenuEntry {
  children: NotesTreeNode[];
}

/** Build the menu tree from the flat (parentId, position)-ordered list. */
export function buildNotesTree(pages: NotesMenuEntry[]): NotesTreeNode[] {
  const byId = new Map(pages.map((p) => [p.id, { ...p, children: [] as NotesTreeNode[] }]));
  const roots: NotesTreeNode[] = [];
  for (const node of byId.values()) {
    if (node.parentId && byId.has(node.parentId)) {
      byId.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  const sortRec = (nodes: NotesTreeNode[]) => {
    nodes.sort((a, b) => a.position - b.position || a.createdDate.localeCompare(b.createdDate));
    nodes.forEach((n) => sortRec(n.children));
  };
  sortRec(roots);
  return roots;
}

/** Count descendants of a page (for the cascade-delete warning). */
export function countDescendants(pages: NotesMenuEntry[], pageId: string): number {
  let count = 0;
  const queue = [pageId];
  while (queue.length) {
    const current = queue.pop()!;
    for (const p of pages) {
      if (p.parentId === current) {
        count++;
        queue.push(p.id);
      }
    }
  }
  return count;
}
