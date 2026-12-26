import { useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useT } from "@/lib/i18n";
import type { RemotePointerCommand } from "@/lib/remote/protocol";

const TAP_SLOP_PX = 4;

/** Ignore tap jitter, then send travel relative to the previous sample. */
export function TouchpadSurface({
  onPointerCommand,
  className,
  children,
  ariaLabel,
}: {
  onPointerCommand: (command: RemotePointerCommand) => void;
  className?: string;
  children?: ReactNode;
  ariaLabel?: string;
}) {
  const t = useT();
  const gesture = useRef<{
    id: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);

  const onPointerDown = (e: ReactPointerEvent) => {
    if (gesture.current || e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Some WebViews only support implicit touch capture.
    }
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  };

  const track = (e: ReactPointerEvent) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.moved && Math.max(Math.abs(dx), Math.abs(dy)) <= TAP_SLOP_PX) return;
    if (!dx && !dy) return;
    g.moved = true;
    g.x = e.clientX;
    g.y = e.clientY;
    onPointerCommand({ action: "pointer", phase: "move", dx, dy });
  };

  const endPointer = (e: ReactPointerEvent) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    track(e);
    gesture.current = null;
    if (!g.moved) onPointerCommand({ action: "pointer", phase: "tap" });
  };

  const cancelPointer = (e: ReactPointerEvent) => {
    if (gesture.current?.id === e.pointerId) gesture.current = null;
  };

  return (
    <div
      role="application"
      aria-label={ariaLabel ?? t("Touchpad. Swipe to move, tap to select.")}
      className={`relative touch-none select-none overflow-hidden ${className ?? ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={(e) => track(e)}
      onPointerUp={endPointer}
      onPointerCancel={cancelPointer}
      onLostPointerCapture={cancelPointer}
      onPointerLeave={cancelPointer}
    >
      {children}
    </div>
  );
}
