// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DmThread } from "@/lib/hr/messagerie";

const markMessagerieRead = vi.fn(async () => ({ ok: true as const, data: undefined }));
const listMessagerieMessages = vi.fn(async () => ({
  ok: true as const,
  data: [
    {
      id: "msg-1",
      thread_id: "thread-1",
      sender_id: "peer-1",
      body: "Message non lu",
      created_at: "2026-12-13T12:00:00.000Z",
      delivered_at: "2026-12-13T12:00:01.000Z",
      read_at: null,
      attachment_name: null,
      attachment_mime: null,
      attachment_size: null,
    },
  ],
}));
const listMessagerieThreads = vi.fn(async () => ({ ok: true as const, data: threads }));

vi.mock("@/lib/actions/hr-messagerie", () => ({
  listMessagerieMessages: (...args: unknown[]) => listMessagerieMessages(...(args as [])),
  listMessagerieThreads: (...args: unknown[]) => listMessagerieThreads(...(args as [])),
  markMessagerieRead: (...args: unknown[]) => markMessagerieRead(...(args as [])),
  openMessagerieThread: vi.fn(),
  sendMessagerieMessage: vi.fn(),
}));

const threads: DmThread[] = [
  {
    id: "thread-1",
    peer_id: "peer-1",
    peer_name: "Amina Benali",
    peer_role: "RH",
    peer_active: true,
    last_body: "Message non lu",
    last_at: "2026-12-13T12:00:00.000Z",
    last_sender: "peer-1",
    last_delivered_at: "2026-12-13T12:00:01.000Z",
    last_read_at: null,
    last_has_file: false,
    unread: 2,
  },
];

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("MessagerieDesk", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  afterEach(() => {
    if (root) act(() => root?.unmount());
    container?.remove();
    root = null;
    container = null;
    vi.clearAllMocks();
  });

  it("shows the conversation list without opening or marking a thread as read", async () => {
    const { MessagerieDesk } = await import("@/components/rh/messagerie-desk");
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <MessagerieDesk meId="me-1" initialThreads={threads} directory={[]} setupError={null} />,
      );
    });

    expect(container.textContent).toContain("Amina Benali");
    expect(container.textContent).toContain("Choisissez une conversation");
    expect(container.textContent?.split("Message non lu").length).toBe(2);
    expect(listMessagerieMessages).not.toHaveBeenCalled();
    expect(markMessagerieRead).not.toHaveBeenCalled();

    const button = [...container.querySelectorAll("button")].find((item) => item.textContent?.includes("Amina Benali"));
    expect(button).toBeTruthy();
    await act(async () => {
      button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(listMessagerieMessages).toHaveBeenCalledWith("thread-1", null);
    expect(markMessagerieRead).toHaveBeenCalledWith("thread-1");
    expect(container.textContent).not.toContain("Choisissez une conversation");
    expect(container.textContent?.split("Message non lu").length).toBeGreaterThan(2);
  });
});
