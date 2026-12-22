"use client";
import { useEffect, useRef } from "react";
export function Waveform({ analyser }: { analyser: AnalyserNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true,
      frame = 0;
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const data = new Uint8Array(analyser.frequencyBinCount);
    function draw() {
      if (!ctx || !alive) return;
      analyser.getByteFrequencyData(data);
      ctx.clearRect(0, 0, 72, 30);
      ctx.fillStyle = "#cf371f";
      for (let i = 0; i < 14; i++) {
        const h = 2 + data[i] * 0.1;
        ctx.fillRect(i * 5, 15 - h / 2, 3, h);
      }
      frame = requestAnimationFrame(draw);
    }
    draw();
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
    };
  }, [analyser]);
  return (
    <span aria-hidden="true" className="recording">
      <canvas width="72" height="30" ref={canvas} />
    </span>
  );
}
