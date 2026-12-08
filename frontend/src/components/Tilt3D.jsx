import { useRef, useState } from 'react';

/**
 * Purely presentational 3D pointer-tracking tilt container with dynamic specular glare.
 * Does not modify or intercept any child event handlers or logic.
 */
export function Tilt3D({ children, className = '', style: externalStyle = {}, maxTilt = 7, scale = 1.015 }) {
  const containerRef = useRef(null);
  const [style, setStyle] = useState({
    transform: 'perspective(1000px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)',
    glareX: 50,
    glareY: 50,
    glareOpacity: 0,
  });

  const handleMouseMove = (e) => {
    const el = containerRef.current;
    if (!el) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;

    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(rect.width, 1);
    const py = (e.clientY - rect.top) / Math.max(rect.height, 1);
    const rotateY = (px - 0.5) * (maxTilt * 2);
    const rotateX = (0.5 - py) * (maxTilt * 2);

    setStyle({
      transform: `perspective(1000px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) scale3d(${scale}, ${scale}, ${scale})`,
      glareX: Math.round(px * 100),
      glareY: Math.round(py * 100),
      glareOpacity: 0.22,
    });
  };

  const handleMouseLeave = () => {
    setStyle({
      transform: 'perspective(1000px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)',
      glareX: 50,
      glareY: 50,
      glareOpacity: 0,
    });
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        ...externalStyle,
        transform: style.transform,
        transformStyle: 'preserve-3d',
        transition: style.glareOpacity
          ? 'transform 0.12s ease-out, box-shadow 0.25s ease'
          : 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.35s ease',
      }}
      className={`tilt-3d-shell relative ${className}`}
    >
      {/* Dynamic holographic specular glare */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300"
        style={{
          opacity: style.glareOpacity,
          background: `radial-gradient(circle at ${style.glareX}% ${style.glareY}%, rgba(196, 181, 253, 0.36), rgba(153, 246, 228, 0.22) 34%, rgba(251, 207, 232, 0.16) 56%, transparent 76%)`,
        }}
      />
      {children}
    </div>
  );
}
