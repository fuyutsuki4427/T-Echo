import { useCallback, useEffect, useRef } from "react";
import type { LookupTriggerMode } from "../types";
import { resolveCaretHitAtPoint } from "../lib/vocabLookup";

export interface LookupGestureHit {
  blockId: string;
  fieldKey: string;
  charOffset: number;
  rect: DOMRect;
  source: LookupTriggerMode;
}

interface UseWordLookupGestureOptions {
  triggerMode: LookupTriggerMode;
  onLookupHit: (hit: LookupGestureHit) => void;
  /** Checked synchronously on tap so dismissing a popover never schedules delayed playback */
  shouldSuppressSinglePlay?: () => boolean;
}

// SINGLE_CLICK_DELAY_MS must be strictly >= DOUBLE_TAP_WINDOW_MS so a valid second tap
// always cancels pending single-click narration before playback starts.
const DOUBLE_TAP_WINDOW_MS = 260;
const SINGLE_CLICK_DELAY_MS = 270;
const DOUBLE_TAP_RADIUS_PX = 34;
const LONG_PRESS_DELAY_MS = 400;
const MOVE_CANCEL_PX = 10;

export function useWordLookupGesture({
  triggerMode,
  onLookupHit,
  shouldSuppressSinglePlay,
}: UseWordLookupGestureOptions) {
  const triggerModeRef = useRef(triggerMode);
  triggerModeRef.current = triggerMode;

  const onLookupHitRef = useRef(onLookupHit);
  onLookupHitRef.current = onLookupHit;

  const shouldSuppressSinglePlayRef = useRef(shouldSuppressSinglePlay);
  shouldSuppressSinglePlayRef.current = shouldSuppressSinglePlay;

  // Double-click / double-tap state
  const pendingClickTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  // Pointer drag + long-press state
  const pointerStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredPointerIdRef = useRef<number | null>(null);
  const suppressClickUntilRef = useRef<number>(0);

  const clearPendingClick = useCallback(() => {
    if (pendingClickTimerRef.current !== null) {
      window.clearTimeout(pendingClickTimerRef.current);
      pendingClickTimerRef.current = null;
    }
  }, []);

  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearPendingClick();
      clearLongPress();
    };
  }, [clearPendingClick, clearLongPress]);

  const fireLookupAt = useCallback(
    (clientX: number, clientY: number, source: LookupTriggerMode): boolean => {
      const hit = resolveCaretHitAtPoint(clientX, clientY);
      if (!hit) return false;

      // Clear browser's default word selection so our clean highlight shows instead
      try {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          sel.removeAllRanges();
        }
      } catch {
        // ignore
      }

      onLookupHitRef.current({
        blockId: hit.blockId,
        fieldKey: hit.fieldKey,
        charOffset: hit.charOffset,
        rect: hit.rect,
        source,
      });
      return true;
    },
    []
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      // Only primary mouse button or touch/pen
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest("button, a, input, select, textarea") &&
        !target.closest("[data-term-trigger='true']")
      ) {
        return;
      }

      pointerStateRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };
      longPressFiredPointerIdRef.current = null;
      suppressClickUntilRef.current = 0;

      clearLongPress();
      if (triggerModeRef.current === "longpress") {
        if (!target.closest("[data-lookup-block][data-lookup-field]")) return;
        const pointerId = e.pointerId;
        const x = e.clientX;
        const y = e.clientY;
        longPressTimerRef.current = window.setTimeout(() => {
          longPressTimerRef.current = null;
          const st = pointerStateRef.current;
          if (!st || st.pointerId !== pointerId || st.moved) return;
          const matched = fireLookupAt(x, y, "longpress");
          if (matched) {
            // Keep suppressing the release click regardless of how long the user keeps holding
            longPressFiredPointerIdRef.current = pointerId;
            try {
              if (typeof navigator !== "undefined" && "vibrate" in navigator) {
                navigator.vibrate(12);
              }
            } catch {
              // ignore
            }
          }
        }, LONG_PRESS_DELAY_MS);
      }
    },
    [clearLongPress, fireLookupAt]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      const st = pointerStateRef.current;
      if (!st || st.pointerId !== e.pointerId) return;
      const dx = e.clientX - st.startX;
      const dy = e.clientY - st.startY;
      if (dx * dx + dy * dy > MOVE_CANCEL_PX * MOVE_CANCEL_PX) {
        st.moved = true;
        clearLongPress();
      }
    },
    [clearLongPress]
  );

  const handlePointerUpOrCancel = useCallback(
    (e: React.PointerEvent) => {
      const st = pointerStateRef.current;
      if (st && st.pointerId === e.pointerId) {
        clearLongPress();
      }
      if (longPressFiredPointerIdRef.current === e.pointerId) {
        // Suppress the synthetic click that immediately follows pointerup
        suppressClickUntilRef.current = Date.now() + 450;
        longPressFiredPointerIdRef.current = null;
      }
    },
    [clearLongPress]
  );

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    if (triggerModeRef.current !== "longpress") return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("[data-lookup-block][data-lookup-field]")) {
      e.preventDefault();
    }
  }, []);

  /**
   * Wrap a sentence/block click action so:
   * - In `dblclick` mode: single tap waits SINGLE_CLICK_DELAY_MS before playing audio; a second tap
   *   within DOUBLE_TAP_WINDOW_MS cancels audio play and synchronously opens word/phrase lookup.
   * - In `longpress` mode: single tap plays immediately (0ms delay), unless a
   *   long-press just fired for this press.
   */
  const handlePlayableClick = useCallback(
    (e: React.MouseEvent, onSinglePlay: () => void) => {
      if (
        longPressFiredPointerIdRef.current !== null ||
        Date.now() < suppressClickUntilRef.current
      ) {
        return;
      }

      // Synchronously honor popover dismissal guard at tap time before scheduling any delayed playback
      if (shouldSuppressSinglePlayRef.current?.()) {
        clearPendingClick();
        lastTapRef.current = null;
        return;
      }

      const target = e.target as HTMLElement | null;
      const inEnglishField = Boolean(
        target?.closest("[data-lookup-block][data-lookup-field]")
      );

      // Don't trigger playback if user dragged to highlight/copy text on desktop
      const st = pointerStateRef.current;
      if (st?.moved) {
        const selText = window.getSelection?.()?.toString().trim();
        if (selText) return;
      }

      if (triggerModeRef.current === "longpress" || !inEnglishField) {
        onSinglePlay();
        return;
      }

      const now = Date.now();
      const x = e.clientX;
      const y = e.clientY;
      const prev = lastTapRef.current;
      // Only treat as double-tap while tap #1's delayed play is still pending (or within window),
      // so a slow second click never fires both narration and lookup.
      const isSecondTap =
        (e.detail >= 2 && pendingClickTimerRef.current !== null) ||
        (prev !== null &&
          now - prev.time <= DOUBLE_TAP_WINDOW_MS &&
          Math.hypot(x - prev.x, y - prev.y) <= DOUBLE_TAP_RADIUS_PX);

      if (isSecondTap) {
        clearPendingClick();
        lastTapRef.current = null;
        const matched = fireLookupAt(x, y, "dblclick");
        if (matched) {
          suppressClickUntilRef.current = now + 260;
        }
        return;
      }

      lastTapRef.current = { time: now, x, y };
      clearPendingClick();
      pendingClickTimerRef.current = window.setTimeout(() => {
        pendingClickTimerRef.current = null;
        onSinglePlay();
      }, SINGLE_CLICK_DELAY_MS);
    },
    [clearPendingClick, fireLookupAt]
  );

  const consumeLongPressSuppression = useCallback(() => {
    if (
      longPressFiredPointerIdRef.current !== null ||
      Date.now() < suppressClickUntilRef.current
    ) {
      longPressFiredPointerIdRef.current = null;
      suppressClickUntilRef.current = 0;
      return true;
    }
    return false;
  }, []);

  return {
    cancelPendingPlay: clearPendingClick,
    consumeLongPressSuppression,
    gestureHandlers: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUpOrCancel,
      onPointerCancel: handlePointerUpOrCancel,
      onContextMenu: handleContextMenu,
    },
    handlePlayableClick,
  };
}
