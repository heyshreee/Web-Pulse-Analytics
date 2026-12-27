import { useEffect, useRef } from 'react';
import fragment from './solar.frag?raw';

const vertex = `
  attribute vec2 position;
  varying vec2 uv;
  void main() {
    uv = position * vec2(0.5, -0.5) + 0.5;
    gl_Position = vec4(position, 0., 1.);
  }
`;

function createRenderer(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  // A repeating noise field lets the shader sample turbulence without CPU frame uploads.
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  const pixels = crypto.getRandomValues(new Uint8Array(256 * 256));
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 256, 256, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, pixels);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  const time = gl.getUniformLocation(program, 'time');
  return {
    render(seconds) {
      gl.uniform1f(time, seconds);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteTexture(texture);
      gl.useProgram(null);
      gl.deleteProgram(program);
    },
  };
}

export default function SolarSmoke() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    let renderer;
    let frame;
    let previous = 0;
    let elapsed = 0;

    function animate(now) {
      if (now - previous >= 32) {
        elapsed += Math.min(now - previous, 80) / 1000;
        previous = now;
        renderer.render(elapsed);
      }
      frame = requestAnimationFrame(animate);
    }
    function update() {
      cancelAnimationFrame(frame);
      if (reduced.matches || document.hidden || !visible) return;
      if (!renderer) {
        canvas.width = Math.min(1280, Math.round(canvas.clientWidth * window.devicePixelRatio));
        canvas.height = Math.min(800, Math.round(canvas.clientHeight * window.devicePixelRatio));
        const gl = canvas.getContext('webgl', { antialias: false, depth: false });
        if (!gl) return;
        renderer = createRenderer(gl);
      }
      if (renderer) frame = requestAnimationFrame(animate);
    }
    function restore() {
      renderer = null;
      update();
    }
    function lost(event) {
      event.preventDefault();
      cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(canvas);
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restore);
    reduced.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restore);
      reduced.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
      renderer?.dispose();
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="solar-smoke" />;
}
