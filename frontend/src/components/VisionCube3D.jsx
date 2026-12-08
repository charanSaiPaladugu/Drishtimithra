import { useRef, useState } from 'react';

/**
 * Interactive 3D holographic tesseract, colorful gyroscope rings,
 * orbiting satellites, drag-to-spin 360° rotation, and click energy pulse.
 * Purely presentational with zero dependencies or business-logic side effects.
 */
export function VisionCube3D() {
  const dragRef = useRef({ dragging: false, startX: 0, startY: 0, baseRx: 0, baseRy: 0 });
  const [rot, setRot] = useState({ rx: -8, ry: 12 });
  const [hovering, setHovering] = useState(false);
  const [pulsing, setPulsing] = useState(false);

  const handlePointerDown = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      baseRx: rot.rx,
      baseRy: rot.ry,
    };
  };

  const handlePointerMove = (e) => {
    if (dragRef.current.dragging) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      setRot({
        rx: dragRef.current.baseRx - dy * 0.65,
        ry: dragRef.current.baseRy + dx * 0.65,
      });
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(rect.width, 1) - 0.5;
    const py = (e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5;
    setHovering(true);
    setRot({ rx: -py * 38, ry: px * 44 });
  };

  const handlePointerUp = () => {
    dragRef.current.dragging = false;
  };

  const handlePointerLeave = () => {
    dragRef.current.dragging = false;
    setHovering(false);
  };

  const handleClick = () => {
    setPulsing(true);
    setTimeout(() => setPulsing(false), 650);
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onClick={handleClick}
      className="vision-3d-stage hidden lg:flex flex-col items-center justify-center select-none cursor-grab active:cursor-grabbing"
      title="Drag to rotate 3D cube or click to pulse"
      aria-hidden="true"
    >
      {/* Multi-color volumetric aurora glow */}
      <div className={`vision-3d-glow ${pulsing ? 'scale-125 brightness-125' : ''}`} />

      {/* Interactive 3D camera rig */}
      <div
        className="vision-rig"
        style={{
          transform: `rotateX(${rot.rx}deg) rotateY(${rot.ry}deg) scale(${pulsing ? 1.14 : hovering ? 1.07 : 1})`,
          transition: dragRef.current.dragging
            ? 'none'
            : hovering
              ? 'transform 0.14s ease-out'
              : 'transform 0.7s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* 3 colorful tilted orbital gyroscope rings with glowing satellites */}
        <div className="vision-orbit-ring vision-orbit-ring--1">
          <span className="vision-satellite vision-satellite--indigo" />
        </div>
        <div className="vision-orbit-ring vision-orbit-ring--2">
          <span className="vision-satellite vision-satellite--cyan" />
        </div>
        <div className="vision-orbit-ring vision-orbit-ring--3">
          <span className="vision-satellite vision-satellite--violet" />
        </div>

        {/* Outer floating 3D glass cube + inner counter-rotating wireframe prism */}
        <div className="vision-cube-wrapper">
          <div className="vision-cube">
            <div className="vision-face vision-face--front">
              <span>VISION</span>
            </div>
            <div className="vision-face vision-face--back">
              <span>RAG</span>
            </div>
            <div className="vision-face vision-face--right">
              <span>OCR</span>
            </div>
            <div className="vision-face vision-face--left">
              <span>VQA</span>
            </div>
            <div className="vision-face vision-face--top" />
            <div className="vision-face vision-face--bottom" />

            <div className="vision-scan-plane" />

            <div className="vision-inner-cube">
              <div className="vision-inner-face vision-inner-face--front" />
              <div className="vision-inner-face vision-inner-face--back" />
              <div className="vision-inner-face vision-inner-face--right" />
              <div className="vision-inner-face vision-inner-face--left" />
              <div className="vision-inner-face vision-inner-face--top" />
              <div className="vision-inner-face vision-inner-face--bottom" />
            </div>

            <div className="vision-core" />
          </div>
        </div>
      </div>

      <span className="mt-2 text-[10px] font-semibold uppercase tracking-widest text-indigo-400/90 dark:text-teal-200/80">
        Drag / Click 3D
      </span>
    </div>
  );
}
