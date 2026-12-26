import React, { useEffect, useRef } from 'react';
import type { AssistantState, ProtocolMode } from '../../shared/types';

interface NeuralCoreCanvasProps {
  protocol: ProtocolMode;
  state: AssistantState;
  energy: number; // 0..1
  onClick: () => void;
}

export const NeuralCoreCanvas: React.FC<NeuralCoreCanvasProps> = ({
  protocol,
  state,
  energy,
  onClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ protocol, state, energy });

  useEffect(() => {
    stateRef.current = { protocol, state, energy };
  }, [protocol, state, energy]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let time = 0;

    const render = () => {
      const { protocol: proto, state: st, energy: eng } = stateRef.current;
      const dpr = window.devicePixelRatio || 1;
      const width = 220;
      const height = 220;

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;

      const speedMult =
        st === 'thinking' || st === 'executing'
          ? 2.8
          : st === 'speaking' || st === 'listening'
            ? 1.9
            : st === 'watching'
              ? 1.5
              : 0.75;

      time += 0.016 * speedMult;

      const activeEnergy =
        st === 'speaking' || st === 'listening'
          ? Math.max(0.22, eng)
          : st === 'thinking' || st === 'executing'
            ? 0.35 + Math.sin(time * 4) * 0.18
            : 0.1 + Math.sin(time * 1.4) * 0.04;

      const primary = proto === 'jarvis' ? '#00e5ff' : '#ff2a4b';
      const secondary = proto === 'jarvis' ? '#f5b82e' : '#ff7b2e';
      const glowRgba =
        proto === 'jarvis'
          ? `rgba(0, 229, 255, ${0.28 + activeEnergy * 0.4})`
          : `rgba(255, 42, 75, ${0.32 + activeEnergy * 0.45})`;

      // Ambient Radial Glow
      const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 98);
      grad.addColorStop(0, glowRgba);
      grad.addColorStop(0.55, proto === 'jarvis' ? 'rgba(0, 229, 255, 0.06)' : 'rgba(255, 42, 75, 0.08)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, 98, 0, Math.PI * 2);
      ctx.fill();

      // Outer segmented HUD ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(time * 0.35);
      ctx.strokeStyle = primary;
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.65;
      const segments = proto === 'jarvis' ? 12 : 6;
      for (let i = 0; i < segments; i++) {
        const a0 = (i * Math.PI * 2) / segments + 0.06;
        const a1 = ((i + 1) * Math.PI * 2) / segments - 0.14;
        ctx.beginPath();
        ctx.arc(0, 0, 88, a0, a1);
        ctx.stroke();
      }
      ctx.restore();

      // Counter-rotating dashed telemetry ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-time * 0.55);
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.55;
      ctx.setLineDash(proto === 'jarvis' ? [6, 10] : [14, 6, 3, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, 74, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Audio-reactive radial spectrum bars
      const bars = proto === 'jarvis' ? 48 : 36;
      const baseR = 54;
      ctx.save();
      ctx.translate(cx, cy);
      for (let i = 0; i < bars; i++) {
        const angle = (i / bars) * Math.PI * 2 + time * 0.25;
        const wave =
          Math.sin(i * 0.65 + time * 5) * 0.5 +
          Math.cos(i * 1.1 - time * 3.5) * 0.5;
        const len = 4 + Math.abs(wave) * (10 + activeEnergy * 24);
        const x1 = Math.cos(angle) * baseR;
        const y1 = Math.sin(angle) * baseR;
        const x2 = Math.cos(angle) * (baseR + len);
        const y2 = Math.sin(angle) * (baseR + len);

        ctx.strokeStyle = i % 4 === 0 ? secondary : primary;
        ctx.lineWidth = proto === 'jarvis' ? 1.8 : 2.1;
        ctx.globalAlpha = 0.45 + activeEnergy * 0.5;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.restore();

      // Inner Arc Reactor / Ultron Neural Polygon
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(proto === 'jarvis' ? time * 0.9 : -time * 1.2);
      ctx.strokeStyle = primary;
      ctx.lineWidth = 2.2;
      ctx.shadowColor = primary;
      ctx.shadowBlur = 14;

      if (proto === 'jarvis') {
        // Arc Reactor core rings + 3 triangular prongs
        ctx.beginPath();
        ctx.arc(0, 0, 42 + activeEnergy * 4, 0, Math.PI * 2);
        ctx.stroke();

        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI * 2) / 3 - Math.PI / 2;
          const x = Math.cos(a) * 32;
          const y = Math.sin(a) * 32;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = secondary;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        // Ultron jagged geodesic neural web
        const pts: Array<[number, number]> = [];
        const nodes = 8;
        for (let i = 0; i < nodes; i++) {
          const a = (i * Math.PI * 2) / nodes;
          const r = 34 + Math.sin(time * 4 + i * 1.7) * (5 + activeEnergy * 9);
          pts.push([Math.cos(a) * r, Math.sin(a) * r]);
        }
        ctx.beginPath();
        pts.forEach(([x, y], idx) => {
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.stroke();

        // Cross-webbed neural synapses
        ctx.lineWidth = 1.1;
        ctx.globalAlpha = 0.7;
        for (let i = 0; i < nodes; i++) {
          const [x1, y1] = pts[i];
          const [x2, y2] = pts[(i + 3) % nodes];
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }
      ctx.restore();

      // Bright Center Core Orb
      const coreR = 14 + activeEnergy * 7;
      const orbGrad = ctx.createRadialGradient(cx, cy, 1, cx, cy, coreR);
      orbGrad.addColorStop(0, '#ffffff');
      orbGrad.addColorStop(0.45, primary);
      orbGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = orbGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, []);

  return (
    <button
      onClick={onClick}
      title="Click core to toggle Voice Command (Alt+Space)"
      style={{
        background: 'transparent',
        border: 'none',
        cursor: 'pointer',
        padding: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: 220, height: 220, display: 'block' }}
      />
    </button>
  );
};
