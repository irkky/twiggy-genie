"use client";
import { useEffect, useRef } from "react";
export function Waveform({ analyser }: { analyser: AnalyserNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const samples = new Float32Array(analyser.fftSize);
    const peaks = new Float32Array(24);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    ctx.fillStyle = getComputedStyle(el).color;
    function draw() {
      if (!ctx) return;
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const value of samples) sum += value * value;
      const level = Math.min(1, Math.sqrt(sum / samples.length) * 6);
      peaks.copyWithin(0, 1);
      peaks[peaks.length - 1] = level;
      ctx.clearRect(0, 0, 192, 60);
      for (let i = 0; i < peaks.length; i++) {
        const h = 4 + Math.round(50 * (reduced.matches ? level : peaks[i]));
        ctx.fillRect(i * 8, 30 - h / 2, 5, h);
      }
    }
    draw();
    const timer = setInterval(draw, reduced.matches ? 250 : 50);
    return () => clearInterval(timer);
  }, [analyser]);
  return (
    <span className="recording" aria-hidden="true">
      <canvas
        ref={canvas}
        width="192"
        height="60"
        style={{ width: 96, height: 30 }}
      />
    </span>
  );
}
