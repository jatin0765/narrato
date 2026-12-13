"use client";

import { useEffect, useRef, useState } from "react";

/** Small "i" button in the corner that shows the designer credit. */
export default function InfoBadge() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="info" ref={box}>
      {open && (
        <div className="info-card" role="dialog" aria-label="About Narrato">
          <span className="info-kicker">Narrato · AI voice studio</span>
          <b>Designed by Jatin Prakash</b>
        </div>
      )}
      <button className="info-btn" aria-expanded={open} aria-label="About this site" onClick={() => setOpen((o) => !o)}>
        i
      </button>
    </div>
  );
}
