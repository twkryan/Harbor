import { useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useT } from "@/lib/i18n";
import type { RemoteNavKey } from "@/lib/remote/protocol";

const SWIPE_STEP_PX = 40;
const TAP_SLOP_PX = 12;

/** Apple TV–style touch surface: swipe moves host focus, tap selects. */
export function TouchpadSurface({
  onNav,
  className,
  children,
  ariaLabel,
}: {
  onNav: (key: RemoteNavKey) => void;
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
    stepped: boolean;
  } | null>(null);

  const onPointerDown = (e: ReactPointerEvent) => {
    if (gesture.current || e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Some WebViews only support implicit touch capture.
    }
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, stepped: false };
  };

  const track = (e: ReactPointerEvent, release = false) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    const distance = Math.max(Math.abs(dx), Math.abs(dy));
    if (distance > TAP_SLOP_PX) g.moved = true;
    // A short flick can finish between move samples. Never count its tail twice.
    const step = release && !g.stepped && distance < SWIPE_STEP_PX ? 24 : SWIPE_STEP_PX;
    if (distance < step) return;
    g.stepped = true;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const key = horizontal ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
    // Preserve sub-step travel when the browser coalesces pointer moves.
    const steps = Math.floor(distance / step);
    const travel = Math.sign(horizontal ? dx : dy) * steps * step;
    g.x = horizontal ? g.x + travel : e.clientX;
    g.y = horizontal ? e.clientY : g.y + travel;
    for (let i = 0; i < Math.min(steps, 3); i++) onNav(key);
  };

  const endPointer = (e: ReactPointerEvent) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    track(e, true);
    gesture.current = null;
    if (!g.moved) onNav("select");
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
