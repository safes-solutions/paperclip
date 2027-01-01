// @vitest-environment jsdom

import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MarkdownEditor } from "./MarkdownEditor";

// Exercise the real plugin graph. A second Lexical instance can send the editor
// into its plain-text fallback even when the dependency versions match.
it("mounts the rich editor with formatting and Paperclip mentions", async () => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() => {
      root.render(
        <MarkdownEditor
          value="Hello **team** [Tester](agent://agent-123)"
          onChange={() => {}}
        />,
      );
    });
    await vi.waitFor(() => {
      expect(host.querySelector('[contenteditable="true"] strong')?.textContent).toBe("team");
      expect(host.querySelector("a")?.getAttribute("href")).toBe("agent://agent-123");
    });
    expect(host.querySelector('[data-testid="markdown-editor-fallback-code"]')).toBeNull();
  } finally {
    root.unmount();
    host.remove();
  }
});
