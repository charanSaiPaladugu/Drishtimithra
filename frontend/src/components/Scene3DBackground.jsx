import { useEffect, useRef } from 'react';

/**
 * Purely decorative, interactive 60fps 3D perspective Canvas background:
 * - Pastel + earthy 3D neural constellation with depth-scaled glowing halos
 * - Receding 3D perspective grid plane
 * - Rotating 3D wireframe octahedron (bottom-left) & 3D tetrahedron (lower-right)
 * - Mouse-reactive 3D camera parallax & click 3D shockwave ripples
 */
export function Scene3DBackground() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    let animationFrameId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let isDark = document.documentElement.classList.contains('dark');
    const themeObserver = new MutationObserver(() => {
      isDark = document.documentElement.classList.contains('dark');
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
    const ripples = [];
    const RIPPLE_HUES = [252, 152, 24, 38, 330];

    const handleMouseMove = (e) => {
      pointer.targetX = (e.clientX / Math.max(width, 1) - 0.5) * 2;
      pointer.targetY = (e.clientY / Math.max(height, 1) - 0.5) * 2;
    };

    const handleClick = (e) => {
      if (reducedMotion) return;
      ripples.push({
        x: e.clientX,
        y: e.clientY,
        radius: 6,
        maxRadius: 210,
        alpha: 0.6,
        hue: RIPPLE_HUES[ripples.length % RIPPLE_HUES.length],
      });
      if (ripples.length > 6) ripples.shift();
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('click', handleClick, { passive: true });

    const PALETTE = [
      [186, 178, 255], // pastel lavender
      [165, 225, 255], // pastel sky
      [153, 246, 228], // pastel mint
      [249, 198, 224], // pastel sakura
      [253, 212, 178], // pastel peach
      [209, 122, 86],  // earthy terracotta
      [126, 161, 129], // earthy sage
      [212, 163, 115], // earthy ochre
      [156, 137, 104], // earthy warm taupe / sandstone
      [138, 154, 91],  // earthy olive moss
    ];

    const NODE_COUNT = 60;
    const nodes = Array.from({ length: NODE_COUNT }, (_, i) => {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / NODE_COUNT);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const radius = 200 + ((i * 61) % 230);
      return {
        x: radius * Math.sin(phi) * Math.cos(theta),
        y: radius * Math.sin(phi) * Math.sin(theta) * 0.72,
        z: radius * Math.cos(phi),
        size: 1.9 + (i % 3) * 0.95,
        color: PALETTE[i % PALETTE.length],
      };
    });

    // 3D Octahedron wireframe (bottom-left)
    const octScale = 96;
    const octVerts = [
      { x: octScale, y: 0, z: 0 },
      { x: -octScale, y: 0, z: 0 },
      { x: 0, y: octScale, z: 0 },
      { x: 0, y: -octScale, z: 0 },
      { x: 0, y: 0, z: octScale },
      { x: 0, y: 0, z: -octScale },
    ];
    const octEdges = [
      [0, 2], [0, 3], [0, 4], [0, 5],
      [1, 2], [1, 3], [1, 4], [1, 5],
      [2, 4], [4, 3], [3, 5], [5, 2],
    ];

    // 3D Tetrahedron wireframe (lower-right, away from hero cube)
    const tetScale = 86;
    const tetVerts = [
      { x: 1, y: 1, z: 1 },
      { x: -1, y: -1, z: 1 },
      { x: -1, y: 1, z: -1 },
      { x: 1, y: -1, z: -1 },
    ].map((v) => {
      const len = Math.hypot(v.x, v.y, v.z);
      return { x: (v.x / len) * tetScale, y: (v.y / len) * tetScale, z: (v.z / len) * tetScale };
    });
    const tetEdges = [
      [0, 1], [0, 2], [0, 3],
      [1, 2], [1, 3], [2, 3],
    ];

    // 3D Gyro Torus Ring Lattice (mid-left edge, balanced pastel+earthy depth)
    const torusMajor = 64;
    const torusMinor = 18;
    const torusRings = 14;
    const torusSides = 8;
    const torusVerts = [];
    const torusEdges = [];
    for (let i = 0; i < torusRings; i++) {
      const u = (i / torusRings) * Math.PI * 2;
      for (let j = 0; j < torusSides; j++) {
        const v = (j / torusSides) * Math.PI * 2;
        const idx = i * torusSides + j;
        torusVerts.push({
          x: (torusMajor + torusMinor * Math.cos(v)) * Math.cos(u),
          y: (torusMajor + torusMinor * Math.cos(v)) * Math.sin(u),
          z: torusMinor * Math.sin(v),
        });
        const nextI = ((i + 1) % torusRings) * torusSides + j;
        const nextJ = i * torusSides + ((j + 1) % torusSides);
        torusEdges.push([idx, nextI], [idx, nextJ]);
      }
    }

    // 3D Starfield Warp Depth Streaks
    const STREAK_COUNT = 22;
    const streaks = Array.from({ length: STREAK_COUNT }, (_, i) => ({
      x: (((i * 173) % 900) - 450) * 1.4,
      y: (((i * 257) % 620) - 310) * 1.3,
      z: ((i * 89) % 540) - 240,
      speed: 2.2 + (i % 4) * 0.9,
      color: PALETTE[(i + 3) % PALETTE.length],
    }));

    const rotate3D = (pt, rx, ry) => {
      const cosY = Math.cos(ry);
      const sinY = Math.sin(ry);
      const x1 = pt.x * cosY - pt.z * sinY;
      const z1 = pt.x * sinY + pt.z * cosY;

      const cosX = Math.cos(rx);
      const sinX = Math.sin(rx);
      const y2 = pt.y * cosX - z1 * sinX;
      const z2 = pt.y * sinX + z1 * cosX;

      return { x: x1, y: y2, z: z2 };
    };

    const project = (pt, cx, cy, focal = 560) => {
      const zOffset = pt.z + 520;
      if (zOffset <= 20) return null;
      const scale = focal / zOffset;
      return { x: cx + pt.x * scale, y: cy + pt.y * scale, scale, z: pt.z };
    };

    let angleY = 0.25;
    let angleX = 0.12;
    let gridPhase = 0;

    const renderFrame = () => {
      ctx.clearRect(0, 0, width, height);

      pointer.x += (pointer.targetX - pointer.x) * 0.06;
      pointer.y += (pointer.targetY - pointer.y) * 0.06;

      if (!reducedMotion) {
        angleY += 0.0026;
        angleX += 0.0011;
        gridPhase = (gridPhase + 0.015) % 1;
      }

      const rx = angleX + pointer.y * 0.35;
      const ry = angleY + pointer.x * 0.45;
      const cx = width * 0.5 + pointer.x * 28;
      const cy = height * 0.48 + pointer.y * 20;

      // 1. Subtle 3D receding perspective floor grid near bottom
      const horizonY = height * 0.64 + pointer.y * 16;
      const vanishX = width * 0.5 + pointer.x * 45;
      ctx.strokeStyle = isDark ? 'rgba(186, 178, 255, 0.07)' : 'rgba(181, 131, 90, 0.08)';
      ctx.lineWidth = 1;
      for (let i = -8; i <= 8; i++) {
        ctx.beginPath();
        ctx.moveTo(vanishX + i * 24, horizonY);
        ctx.lineTo(vanishX + i * 240, height + 40);
        ctx.stroke();
      }
      for (let row = 0; row < 7; row++) {
        const tRow = ((row + gridPhase) / 7) ** 2;
        const yLine = horizonY + tRow * (height - horizonY + 30);
        ctx.beginPath();
        ctx.moveTo(0, yLine);
        ctx.lineTo(width, yLine);
        ctx.stroke();
      }

      // 2. Project neural nodes
      const projectedNodes = nodes
        .map((n) => {
          const r = rotate3D(n, rx, ry);
          const p = project(r, cx, cy);
          return p ? { ...p, size: n.size, color: n.color } : null;
        })
        .filter(Boolean);

      // 3. Draw neural 3D edges
      const maxDist = 152;
      for (let i = 0; i < projectedNodes.length; i++) {
        for (let j = i + 1; j < projectedNodes.length; j++) {
          const a = projectedNodes[i];
          const b = projectedNodes[j];
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          if (dist < maxDist) {
            const depthFactor = Math.max(0.15, Math.min(1, ((a.scale + b.scale) * 0.5 - 0.45) * 1.1));
            const alpha = (1 - dist / maxDist) * depthFactor * (isDark ? 0.28 : 0.22);
            const [r, g, bl] = a.color;
            ctx.strokeStyle = `rgba(${r}, ${g}, ${bl}, ${alpha.toFixed(3)})`;
            ctx.lineWidth = Math.max(0.6, depthFactor * 1.3);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      // 4. Draw 3D wireframe octahedron (bottom-left)
      const octCenterX = width * 0.13 + pointer.x * 26;
      const octCenterY = height * 0.78 + pointer.y * 22;
      const octProjected = octVerts.map((v) =>
        project(rotate3D(v, rx * 1.7, -ry * 1.3), octCenterX, octCenterY, 500)
      );
      ctx.strokeStyle = isDark ? 'rgba(212, 163, 115, 0.26)' : 'rgba(181, 131, 90, 0.28)';
      ctx.lineWidth = 1.25;
      for (const [i, j] of octEdges) {
        const p1 = octProjected[i];
        const p2 = octProjected[j];
        if (p1 && p2) {
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
      }

      // 5. Draw 3D wireframe tetrahedron (bottom-right)
      const tetCenterX = width * 0.87 - pointer.x * 24;
      const tetCenterY = height * 0.8 + pointer.y * 20;
      const tetProjected = tetVerts.map((v) =>
        project(rotate3D(v, -rx * 1.5, ry * 1.8), tetCenterX, tetCenterY, 500)
      );
      ctx.strokeStyle = isDark ? 'rgba(153, 246, 228, 0.26)' : 'rgba(126, 161, 129, 0.28)';
      ctx.lineWidth = 1.25;
      for (const [i, j] of tetEdges) {
        const p1 = tetProjected[i];
        const p2 = tetProjected[j];
        if (p1 && p2) {
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
      }

      // 5b. Draw 3D wireframe torus ring lattice (mid-left, keeps top-right clear)
      const torusCenterX = width * 0.09 + pointer.x * 18;
      const torusCenterY = height * 0.34 - pointer.y * 16;
      const torusProjected = torusVerts.map((v) =>
        project(rotate3D(v, rx * 1.35 + 0.55, ry * 1.2), torusCenterX, torusCenterY, 520)
      );
      ctx.strokeStyle = isDark ? 'rgba(186, 178, 255, 0.16)' : 'rgba(194, 109, 74, 0.16)';
      ctx.lineWidth = 0.9;
      for (const [i, j] of torusEdges) {
        const p1 = torusProjected[i];
        const p2 = torusProjected[j];
        if (p1 && p2) {
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
      }

      // 5c. 3D Starfield Warp Depth Streaks
      for (const st of streaks) {
        if (!reducedMotion) {
          st.z -= st.speed;
          if (st.z < -260) st.z = 300;
        }
        const pHead = project(st, cx, cy, 560);
        const pTail = project({ x: st.x, y: st.y, z: st.z + 24 }, cx, cy, 560);
        if (pHead && pTail) {
          const [r, g, b] = st.color;
          const alpha = Math.max(0.08, Math.min(0.4, pHead.scale * 0.25));
          ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
          ctx.lineWidth = Math.max(0.8, pHead.scale * 1.3);
          ctx.beginPath();
          ctx.moveTo(pTail.x, pTail.y);
          ctx.lineTo(pHead.x, pHead.y);
          ctx.stroke();
        }
      }

      // 6. Depth-sort & draw glowing 3D particles with soft halos for foreground nodes
      projectedNodes.sort((a, b) => a.z - b.z);
      for (const p of projectedNodes) {
        const radius = Math.max(1, p.size * p.scale);
        const alpha = Math.max(0.22, Math.min(0.92, p.scale * 0.78));
        const [r, g, b] = p.color;

        if (p.scale > 1.05) {
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(alpha * 0.18).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, radius * 2.6, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${isDark ? alpha : Math.min(0.95, alpha)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // 7. Interactive 3D click shockwave ripples (double concentric perspective rings)
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.radius += 5;
        rp.alpha *= 0.94;
        if (rp.alpha < 0.02 || rp.radius > rp.maxRadius) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.translate(rp.x, rp.y);
        ctx.scale(1, 0.54);
        ctx.strokeStyle = `hsla(${rp.hue}, 84%, 72%, ${rp.alpha.toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, rp.radius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = `hsla(${(rp.hue + 40) % 360}, 84%, 76%, ${(rp.alpha * 0.6).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, rp.radius * 0.65, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (!reducedMotion) {
        animationFrameId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();

    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('click', handleClick);
      themeObserver.disconnect();
      if (animationFrameId) window.cancelAnimationFrame(animationFrameId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 opacity-95 dark:opacity-100"
    />
  );
}
