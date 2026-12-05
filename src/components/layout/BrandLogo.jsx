"use client";

import { useEffect, useRef } from "react";

export function BrandLogo() {
  const wheel = useRef(null);
  const frame = useRef(0);
  const currentRate = useRef(1);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function adjustSpeed(targetRate) {
    cancelAnimationFrame(frame.current);
    const animation = wheel.current?.getAnimations?.()[0];
    if (!animation?.updatePlaybackRate) return;

    const initialRate = currentRate.current;
    const start = performance.now();
    function accelerate(now) {
      const progress = Math.min((now - start) / 260, 1);
      const eased = 1 - (1 - progress) ** 2;
      currentRate.current = initialRate + (targetRate - initialRate) * eased;
      animation.updatePlaybackRate(currentRate.current);
      if (progress < 1) frame.current = requestAnimationFrame(accelerate);
    }
    frame.current = requestAnimationFrame(accelerate);
  }

  return <span className="brand group" onPointerEnter={() => adjustSpeed(2.4)} onPointerLeave={() => adjustSpeed(1)}>
    <span className="brand-mark transition-shadow group-hover:shadow-emerald-500/40">
      <svg width="40" height="40" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <g ref={wheel} className="brand-wheel motion-safe:animate-[spin_14s_linear_infinite]">
          <circle cx="20" cy="20" r="15.3" stroke="#10b981" strokeWidth="1.8" strokeDasharray="13 5 4 2" strokeLinecap="round" />
          <circle cx="20" cy="20" r="12.7" stroke="#059669" strokeWidth="1.15" strokeDasharray="1 3" />
        </g>
        <path d="M11.6 20.8a8.4 8.4 0 0 1 16.8 0" stroke="#a7f3d0" strokeWidth="1.45" strokeLinecap="round" />
        <path d="M13.4 26.3h13.2" stroke="#059669" strokeWidth="1.15" strokeLinecap="round" />
        <g className="brand-gauge" stroke="#5eead4" strokeWidth="2.1" strokeLinecap="round">
          <path d="M15.9 23.7v-2.5M20 23.7v-4.6M24.1 23.7v-6.4" />
        </g>
      </svg>
    </span>
    <span className="brand-word font-bold tracking-normal">Rodas<span className="brand-accent">Flow</span></span>
  </span>;
}
