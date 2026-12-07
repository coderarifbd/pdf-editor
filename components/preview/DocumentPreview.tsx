"use client";

import { useEffect, useState } from "react";

const PAGE_WIDTH = 816;

export function DocumentPreview({ html, pending }: { html: string; pending: boolean }) {
  const [scale, setScale] = useState(1);
  const [pane, setPane] = useState<HTMLElement | null>(null);
  const [frame, setFrame] = useState<HTMLIFrameElement | null>(null);
  const [height, setHeight] = useState(1400);

  useEffect(() => {
    if (!pane) return;
    const update = () => {
      const available = Math.max(320, pane.clientWidth - 16);
      setScale(Math.min(1.4, available / PAGE_WIDTH));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(pane);
    return () => observer.disconnect();
  }, [pane]);

  function fit() {
    const documentHeight = frame?.contentDocument?.documentElement.scrollHeight;
    if (documentHeight) setHeight(documentHeight);
  }

  return (
    <aside ref={setPane} className="h-full overflow-auto bg-zinc-100 px-2 py-3">
      <div className="mb-2 flex items-center justify-between gap-3 text-xs text-zinc-500">
        <span>Live preview</span>
        <span>{pending ? "Updating…" : "Page stamps are applied in the exported PDF."}</span>
      </div>
      <div style={{ width: PAGE_WIDTH * scale, height: height * scale }}>
        <iframe
          ref={setFrame}
          title="Order preview"
          srcDoc={html}
          onLoad={fit}
          style={{
            width: PAGE_WIDTH,
            height,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
            background: "white",
            border: "1px solid #d4d4d8",
          }}
        />
      </div>
    </aside>
  );
}
