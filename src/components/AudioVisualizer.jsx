import React, { useEffect, useRef } from 'react';

export function AudioVisualizer({ isPlaying, bars = 28, height = 34, className = '' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const levels = new Float32Array(bars).fill(0.08);
    const phases = Array.from({ length: bars }, (_, i) => i * 0.45);
    let t = 0;

    const render = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w > 0 && h > 0) {
        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
          canvas.width = w * dpr;
          canvas.height = h * dpr;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, '#00e5ff');
        grad.addColorStop(0.5, '#6d4aff');
        grad.addColorStop(1, '#e838f5');
        ctx.fillStyle = grad;

        t += isPlaying ? 0.085 : 0.02;
        const gap = 3;
        const barW = Math.max(2, (w - gap * (bars - 1)) / bars);

        for (let i = 0; i < bars; i++) {
          let target = 0.08;
          if (isPlaying) {
            const wave1 = Math.sin(t * 1.4 + phases[i]) * 0.35 + 0.45;
            const wave2 = Math.cos(t * 2.3 - phases[i] * 0.7) * 0.25 + 0.25;
            const centerBoost = 1 - Math.abs(i / (bars - 1) - 0.5) * 0.45;
            target = Math.min(0.98, Math.max(0.14, (wave1 * 0.6 + wave2 * 0.4) * centerBoost));
          }
          levels[i] += (target - levels[i]) * (isPlaying ? 0.22 : 0.14);

          const barH = Math.max(3, levels[i] * h);
          const x = i * (barW + gap);
          const y = (h - barH) / 2;
          ctx.beginPath();
          ctx.roundRect(x, y, barW, barH, 999);
          ctx.fill();
        }
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [bars, isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      className={`audio-visualizer ${className}`}
      style={{ width: '100%', height }}
      aria-hidden="true"
    />
  );
}
