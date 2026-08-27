/**
 * Laço de render via `requestAnimationFrame`, desacoplado do laço de
 * integração do worker (ARCHITECTURE.md Seção 3) — lê o ring buffer
 * diretamente de uma ref, nunca dispara re-render do React por frame.
 * Também mede fps (ARCHITECTURE.md Seção 6/8 — contador de desempenho
 * visível na UI). Fase 2: desenha os dois loops P-V (VE e VD).
 */

import { useEffect, useRef, useState } from "react";
import type { SimParams } from "../core/params.ts";
import { drawPvLoop } from "../render/canvasPvLoop.ts";
import { drawTraces } from "../render/canvasTraces.ts";
import type { RingBuffer } from "../render/ringBuffer.ts";

export function useRenderLoop(
  ringRef: React.RefObject<RingBuffer>,
  paramsRef: React.RefObject<SimParams>,
  pvVeCanvasRef: React.RefObject<HTMLCanvasElement | null>,
  pvVdCanvasRef: React.RefObject<HTMLCanvasElement | null>,
  tracesCanvasRef: React.RefObject<HTMLCanvasElement | null>,
) {
  const [fps, setFps] = useState(0);
  const frameCountRef = useRef(0);
  const fpsWindowStartRef = useRef(0);

  useEffect(() => {
    let rafId: number;

    function frame(now: number) {
      const pvVeCanvas = pvVeCanvasRef.current;
      const pvVdCanvas = pvVdCanvasRef.current;
      const tracesCanvas = tracesCanvasRef.current;
      const ring = ringRef.current;
      const params = paramsRef.current;

      if (ring && params) {
        const samplesPerCycle = Math.round((60 / params.heartRate) / 0.0003);

        if (pvVeCanvas) {
          const ctx = pvVeCanvas.getContext("2d");
          if (ctx) {
            drawPvLoop(
              ctx,
              pvVeCanvas.width,
              pvVeCanvas.height,
              ring,
              params,
              samplesPerCycle,
              "VE",
            );
          }
        }
        if (pvVdCanvas) {
          const ctx = pvVdCanvas.getContext("2d");
          if (ctx) {
            drawPvLoop(
              ctx,
              pvVdCanvas.width,
              pvVdCanvas.height,
              ring,
              params,
              samplesPerCycle,
              "VD",
            );
          }
        }
      }
      if (tracesCanvas && ring) {
        const ctx = tracesCanvas.getContext("2d");
        if (ctx) drawTraces(ctx, tracesCanvas.width, tracesCanvas.height, ring);
      }

      frameCountRef.current++;
      if (fpsWindowStartRef.current === 0) fpsWindowStartRef.current = now;
      const elapsed = now - fpsWindowStartRef.current;
      if (elapsed >= 500) {
        setFps(Math.round((frameCountRef.current * 1000) / elapsed));
        frameCountRef.current = 0;
        fpsWindowStartRef.current = now;
      }

      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [ringRef, paramsRef, pvVeCanvasRef, pvVdCanvasRef, tracesCanvasRef]);

  return fps;
}
