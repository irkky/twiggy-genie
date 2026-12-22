"use client";
import { useEffect, useRef } from "react";
export function Waveform() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true,
      frame = 0;
    let stream: MediaStream | undefined, audio: AudioContext | undefined;
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || !navigator.mediaDevices || !window.AudioContext) return;
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((s) => {
        if (!alive) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        audio = new AudioContext();
        const analyser = audio.createAnalyser();
        audio.createMediaStreamSource(s).connect(analyser);
        analyser.fftSize = 256;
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
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches) draw();
      })
      .catch(() => {});
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
      void audio?.close();
    };
  }, []);
  return (
    <span role="status" className="recording">
      <span className="sr-only">Listening</span>
      <canvas width="72" height="30" ref={canvas} />
    </span>
  );
}
