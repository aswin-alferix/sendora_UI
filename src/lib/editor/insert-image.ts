import type { Editor } from "@tiptap/core";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";

export interface ImageAttrs {
    src: string;
    alt?: string;
    width?: number;
}

/**
 * Insert an image on its own line, without replacing anything.
 *
 * - The user has put a cursor in the body: the image goes right after it
 *   (after the selected text or image, never in place of it).
 * - Otherwise (the body was never clicked): it goes at the end.
 *
 * Then the cursor moves below the image and it is scrolled into view.
 */
export function insertImageBlock(editor: Editor, attrs: ImageAttrs, hasUserCursor: boolean): void {
    const { selection, doc } = editor.state;
    let from = hasUserCursor ? selection.to : doc.content.size;
    let to = from;

    // At the very end with an empty last line: use that line instead of adding one below it.
    const last = doc.lastChild;
    if (from === doc.content.size && last && last.type.name === "paragraph" && last.content.size === 0) {
        from = doc.content.size - last.nodeSize;
        to = doc.content.size;
    } else if (selection instanceof NodeSelection || selection.empty === false) {
        // Keep whatever is selected: insert after it.
        to = from;
    }

    const atEnd = to === doc.content.size;
    editor
        .chain()
        .insertContentAt({ from, to }, [
            { type: "paragraph", content: [{ type: "image", attrs }] },
            // A line to keep typing on, only when nothing follows the image.
            ...(atEnd ? [{ type: "paragraph" }] : []),
        ])
        .command(({ tr }) => {
            // Cursor just below the image.
            const after = tr.mapping.map(to, 1);
            tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(after, tr.doc.content.size)), atEnd ? -1 : 1));
            return true;
        })
        .scrollIntoView()
        .focus()
        .run();
}
