import { useEffect, useRef } from 'react';
import world from '../../assets/world-110m.json';

const radians = Math.PI / 180;
const cities = {
  Bengaluru: [77.6, 13], Berlin: [13.4, 52.5], 'San Francisco': [-122.4, 37.8],
  London: [-0.1, 51.5], Tokyo: [139.7, 35.7], Toronto: [-79.4, 43.7],
};

// Decode the bundled TopoJSON boundary arcs once, then project the visible hemisphere.
const borders = world.arcs.map(arc => {
  let x = 0;
  let y = 0;
  return arc.map(([dx, dy]) => {
    x += dx;
    y += dy;
    return [x * world.transform.scale[0] + world.transform.translate[0],
      y * world.transform.scale[1] + world.transform.translate[1]];
  });
});

export default function DemoGlobe({ city, running }) {
  const canvas = useRef(null);
  const rotation = useRef(cities[city][0]);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el.getContext('2d');
    const start = rotation.current;
    const delta = ((cities[city][0] - start + 540) % 360) - 180;
    const begin = performance.now();
    let frame;
    function draw(now) {
      const t = running ? Math.min(1, Math.max(0, (now - begin) / 850)) : 1;
      const angle = start + delta * (1 - (1 - t) ** 3);
      rotation.current = angle;
      const radius = 106;
      ctx.clearRect(0, 0, 240, 240);
      const tilt = 27 * radians;
      function project([lon, lat]) {
        const lambda = (lon - angle) * radians;
        const phi = lat * radians;
        const z = Math.cos(phi) * Math.cos(lambda);
        const y = Math.sin(phi);
        if (z * Math.cos(tilt) + y * Math.sin(tilt) < 0) return null;
        return [120 + radius * Math.cos(phi) * Math.sin(lambda),
          120 - radius * (y * Math.cos(tilt) - z * Math.sin(tilt))];
      }
      function line(points) {
        let pen = false;
        for (const point of points) {
          const xy = project(point);
          if (xy) {
            if (pen) ctx.lineTo(...xy);
            else ctx.moveTo(...xy);
          }
          pen = !!xy;
        }
      }
      ctx.beginPath();
      ctx.arc(120, 120, radius, 0, 2 * Math.PI);
      ctx.fillStyle = '#111116';
      ctx.fill();
      ctx.strokeStyle = '#353540';
      ctx.stroke();
      ctx.beginPath();
      for (let i = -180; i < 180; i += 30) line(Array.from({ length: 61 }, (_, j) => [i, 3*j - 90]));
      for (let i = -60; i <= 60; i += 30) line(Array.from({ length: 121 }, (_, j) => [3*j - 180, i]));
      ctx.strokeStyle = '#23232c';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.beginPath();
      borders.forEach(line);
      ctx.strokeStyle = '#52525b';
      ctx.stroke();
      for (const [key, coords] of Object.entries(cities)) {
        const point = project(coords);
        if (!point) continue;
        ctx.beginPath();
        ctx.arc(...point, key === city ? 4 : 2, 0, Math.PI * 2);
        ctx.fillStyle = key === city ? '#929ff8' : '#5e6ad2';
        ctx.fill();
        if (key === city) {
          ctx.beginPath();
          ctx.arc(...point, 6 + t * 6, 0, Math.PI * 2);
          ctx.strokeStyle = '#5e6ad2';
          ctx.stroke();
        }
      }
      if (t < 1) frame = requestAnimationFrame(draw);
    }
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    draw(begin);
    return () => cancelAnimationFrame(frame);
  }, [city, running]);
  return <canvas ref={canvas} className="demo-globe" width="480" height="480" aria-hidden="true" />;
}
