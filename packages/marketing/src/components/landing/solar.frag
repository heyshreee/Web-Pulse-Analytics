precision highp float;
varying vec2 uv;
uniform float time;
uniform sampler2D grain;

float noise(vec2 p) {
  return texture2D(grain, (p + 0.5) / 256.0).r - 0.5;
}

float clouds(vec2 p) {
  float sum = 0.0;
  float weight = 0.6;
  for (int i = 0; i < 5; i++) {
    sum += weight * noise(p);
    p = mat2(1.64, 1.23, -1.23, 1.64) * p;
    weight *= 0.56;
  }
  return sum;
}

// Staggered lifetimes keep the flakes sparse as they lift away from the rim.
float flakes(vec2 p, float seed) {
  float cell = floor(p.x * 80.0);
  vec2 random = vec2(cell, seed);
  float age = fract(time * (0.23 + noise(random) * 0.21) + noise(random + 12.0));
  float x = fract(p.x * 80.0) - 0.5 - 0.32 * sin(cell + age * 5.0);
  float y = p.y - age * (0.14 + noise(random + 42.0) * 0.14);
  float radius = length(vec2(x * 0.015, y * 0.65));
  return (1.0 - smoothstep(0.0, 0.0024, radius)) * sin(age * 3.14159);
}

void main() {
  // Project both visible hemispheres into the same coordinates as the still fallback.
  vec2 top = (uv - vec2(0.5, -0.115)) / vec2(0.493, 0.645);
  vec2 bottom = (vec2(uv.x, 1.0 - uv.y) - vec2(0.5, -0.38)) / vec2(0.59, 0.70);
  float dt = (length(top) - 1.0) * 0.645;
  float db = (length(bottom) - 1.0) * 0.70;
  bool upper = dt < db;
  vec2 q = upper ? top : bottom;
  float d = min(dt, db);
  if (d < -0.22 || d > 0.24) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float spin = upper ? 0.085 : -0.066;
  float light = 0.0;
  if (d < 0.0) {
    vec3 normal = vec3(q, sqrt(max(0.0, 1.0 - dot(q, q))));
    // Tilt the rotation axis so features travel across the entire visible arc.
    vec2 axis = mat2(0.8, 0.6, -0.6, 0.8) * normal.xy;
    float angle = time * spin;
    vec2 xz = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * vec2(axis.x, normal.z);
    vec3 point = vec3(xz.x, axis.y, xz.y);
    // Blend projections to avoid stretching where one plane turns edge-on.
    vec3 weights = point * point;
    float flow = weights.x * clouds(point.yz * 12.0)
               + weights.y * clouds(point.zx * 12.0)
               + weights.z * clouds(point.xy * 12.0);
    float detail = clouds(point.xy * 37.0 + flow * 3.5);
    light = (0.20 + flow * 0.64 + detail * 0.53) * exp(d * 17.0);
  }

  if (d > -0.025) {
    // Tangential shear and rising currents bend the fine strands at different speeds.
    vec2 p = vec2(atan(q.x, q.y) * 0.56, max(d, 0.0));
    float phase = upper ? 0.0 : 37.0;
    float t = time * 0.32 + phase;
    vec2 wind = vec2(spin * t * 0.22, t * 0.044);
    vec2 base = (p - wind) * vec2(13.0, 9.0);
    vec2 curl = vec2(clouds(base + t * 0.13), clouds(base + 23.0 - t * 0.11));
    // Let the wisps drift apart as they rise, keeping their roots close to the rim.
    float spread = smoothstep(0.0, 0.14, p.y);
    vec2 plume = (p - wind * 1.4) * vec2(34.0, 15.0) + curl * vec2(2.5 + spread, 2.5);
    float smoke = clouds(plume);
    float dust = clouds(plume * 2.8 + smoke * 2.0);
    float density = smoothstep(-0.23, 0.39, smoke + dust * 0.45 + curl.x * 0.55);
    float body = exp(-max(d, 0.0) * 17.0) * smoothstep(-0.025, 0.012, d);
    light += body * density * (0.53 + dust * 0.42);
    float flakeDrift = spin * (time + phase) * 0.22;
    light += 0.85 * flakes(p - vec2(flakeDrift, 0.0), upper ? 6.0 : 11.0) * smoothstep(0.0, 0.01, d);
  }
  light *= smoothstep(-0.22, -0.14, d) * (1.0 - smoothstep(0.15, 0.24, d));
  light *= smoothstep(0.0, 0.04, abs(dt - db));
  gl_FragColor = vec4(clamp(light, 0.0, 1.0));
}
