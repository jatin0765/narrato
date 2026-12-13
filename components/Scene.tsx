"use client";

// Full-screen 3D background: a liquid "voice orb" that breathes when idle,
// swirls while audio is being generated, and reacts to the playing audio.
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { EffectComposer, Bloom, Vignette, SMAA } from "@react-three/postprocessing";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { bus, readLevels } from "@/lib/audioBus";

const noise = /* glsl */ `
// Simplex 3D noise — Ashima Arts / Stefan Gustavson (MIT)
vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x,289.0);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.0-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+2.0*C.xxx;vec3 x3=x0-1.0+3.0*C.xxx;
  i=mod(i,289.0);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=1.0/7.0;vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;vec4 s1=floor(b1)*2.0+1.0;vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

const vert = /* glsl */ `
uniform float uTime; uniform float uAmp; uniform float uBass;
varying float vDisp; varying vec3 vNormal; varying vec3 vView;
${noise}
void main(){
  float t = uTime * 0.35;
  float n = snoise(normal * 1.6 + vec3(t)) * (0.07 + uAmp * 0.5);
  n += snoise(normal * 4.0 - vec3(t * 1.7)) * (0.03 + uBass * 0.25);
  vec3 pos = position + normal * n;
  vDisp = n;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const frag = /* glsl */ `
uniform vec3 uA; uniform vec3 uB; uniform vec3 uC; uniform float uAmp; uniform float uHover;
varying float vDisp; varying vec3 vNormal; varying vec3 vView;
void main(){
  float fres = pow(1.0 - max(dot(vNormal, vView), 0.0), 2.4);
  vec3 col = mix(uA, uB, smoothstep(-0.15, 0.3, vDisp));
  col = mix(col, uC, fres * 0.9);
  col += fres * (0.18 + uAmp * 1.1 + uHover * 0.45);
  gl_FragColor = vec4(col, 1.0);
}`;

// ── Mouse tracking ───────────────────────────────────────────────
// The 3D canvas sits *behind* the page, so it never receives mouse events
// itself. We track the pointer on the whole window instead.
const ptr = { x: 0, y: 0, inside: false };
const reduceMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
/** Frame-rate independent smoothing. */
const damp = (a: number, b: number, speed: number, dt: number) => a + (b - a) * (1 - Math.exp(-speed * dt));

function usePointer() {
  useEffect(() => {
    const move = (e: PointerEvent) => {
      ptr.x = (e.clientX / window.innerWidth) * 2 - 1;
      ptr.y = -(e.clientY / window.innerHeight) * 2 + 1;
      ptr.inside = true;
    };
    const leave = () => (ptr.inside = false);
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("blur", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      window.removeEventListener("blur", leave);
    };
  }, []);
}

function Orb() {
  const tilt = useRef<THREE.Group>(null);
  const mesh = useRef<THREE.Mesh>(null);
  const smooth = useRef({ amp: 0, bass: 0, hover: 0, tx: 0, ty: 0 });
  const world = useMemo(() => new THREE.Vector3(), []);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uAmp: { value: 0 },
      uBass: { value: 0 },
      uHover: { value: 0 },
      uA: { value: new THREE.Color("#061a2e") },
      uB: { value: new THREE.Color("#19e3c1") },
      uC: { value: new THREE.Color("#ff6b4a") },
    }),
    [],
  );

  useFrame((state, dt) => {
    if (!mesh.current || !tilt.current) return;
    const s = smooth.current;
    const lv = readLevels();
    const gen = bus.generating ? 0.35 + Math.sin(state.clock.elapsedTime * 6) * 0.1 : 0;

    // How close is the mouse to the orb on screen? (0 = far, 1 = right on it)
    mesh.current.getWorldPosition(world).project(state.camera);
    const aspect = state.size.width / state.size.height;
    const dx = (ptr.x - world.x) * aspect;
    const dy = ptr.y - world.y;
    const near = ptr.inside && !reduceMotion() ? THREE.MathUtils.smoothstep(1 - Math.hypot(dx, dy) / 0.9, 0, 1) : 0;

    s.amp = damp(s.amp, Math.max(lv.level * 1.8, gen), 8, dt);
    s.bass = damp(s.bass, lv.bass, 10, dt);
    s.hover = damp(s.hover, near, 4, dt);
    // Lean gently toward the cursor, settle back when it leaves.
    s.tx = damp(s.tx, ptr.inside ? -dy * 0.35 : 0, 3, dt);
    s.ty = damp(s.ty, ptr.inside ? dx * 0.35 : 0, 3, dt);

    const energy = s.amp + s.hover * 0.22;
    uniforms.uTime.value += dt * (1 + energy * 3);
    uniforms.uAmp.value = energy;
    uniforms.uBass.value = s.bass;
    uniforms.uHover.value = s.hover;

    tilt.current.rotation.set(s.tx, s.ty, 0);
    mesh.current.rotation.y += dt * (0.08 + s.amp * 0.6);
    mesh.current.rotation.x += dt * 0.03;
    mesh.current.scale.setScalar(1 + s.bass * 0.18 + s.hover * 0.06);
  });

  return (
    <group ref={tilt}>
      <mesh ref={mesh}>
        <icosahedronGeometry args={[1.15, 48]} />
        <shaderMaterial vertexShader={vert} fragmentShader={frag} uniforms={uniforms} />
      </mesh>
    </group>
  );
}

/** Soft round dot, so stars stay smooth instead of shimmering square pixels. */
function useDotTexture() {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.35, "rgba(255,255,255,0.6)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
}

function Particles({ count = 1400 }) {
  const pts = useRef<THREE.Points>(null);
  const dot = useDotTexture();
  // Stars live in a flat, wide disc *behind* the orb and only spin in the screen
  // plane, so none of them ever flies past the camera or in and out of the fog.
  const positions = useMemo(() => {
    const a = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = Math.sqrt(Math.random()) * 18;
      const th = Math.random() * Math.PI * 2;
      a.set([Math.cos(th) * r, Math.sin(th) * r, -2 - Math.random() * 10], i * 3);
    }
    return a;
  }, [count]);

  useFrame((_, dt) => {
    if (!pts.current) return;
    const lv = readLevels().treble;
    pts.current.rotation.z += dt * (0.008 + lv * 0.12);
  });

  return (
    <points ref={pts}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        map={dot}
        size={0.09}
        color="#bff7ee"
        transparent
        opacity={0.5}
        sizeAttenuation
        depthWrite={false}
        fog={false}
      />
    </points>
  );
}

function Rings() {
  const g = useRef<THREE.Group>(null);
  useFrame((state, dt) => {
    if (!g.current) return;
    const lv = readLevels().mid;
    g.current.children.forEach((c, i) => {
      c.rotation.z += dt * (0.08 + i * 0.04) * (i % 2 ? -1 : 1);
      c.rotation.x = Math.PI / 2.4 + Math.sin(state.clock.elapsedTime * 0.3 + i) * 0.08;
      c.scale.setScalar(damp(c.scale.x, 1 + lv * 0.25 * (i + 1), 6, dt));
    });
  });
  return (
    <group ref={g}>
      {[2.0, 2.35, 2.75].map((r, i) => (
        <mesh key={r}>
          {/* Thicker tubes + MSAA below = steady lines instead of flickering hairlines */}
          <torusGeometry args={[r, 0.012 + i * 0.002, 12, 256]} />
          <meshBasicMaterial color={i === 1 ? "#ff6b4a" : "#19e3c1"} transparent opacity={0.42 - i * 0.09} depthWrite={false} fog={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Gentle camera parallax that follows the mouse anywhere on the page. */
function Rig() {
  const { camera } = useThree();
  useFrame((_, dt) => {
    const on = ptr.inside && !reduceMotion();
    camera.position.x = damp(camera.position.x, on ? ptr.x * 0.5 : 0, 2.5, dt);
    camera.position.y = damp(camera.position.y, on ? ptr.y * 0.3 : 0, 2.5, dt);
    camera.lookAt(0, 0, 0);
  });
  return null;
}

/** Orb sits to the right on wide screens, above the content on phones. */
function Stage() {
  const { size } = useThree();
  const wide = size.width / size.height > 1.1;
  return (
    <group position={wide ? [2.0, 0.35, 0] : [0, 1.5, -1]} scale={wide ? 1 : 0.72}>
      <Orb />
      <Rings />
    </group>
  );
}

export default function Scene() {
  usePointer();
  return (
    <Canvas
      className="scene"
      dpr={[1, 1.75]}
      camera={{ position: [0, 0, 6], fov: 45 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
    >
      <color attach="background" args={["#05070d"]} />
      <fog attach="fog" args={["#05070d", 7, 16]} />
      <Stage />
      <Particles />
      <Rig />
      {/* multisampling={0}: MSAA render targets caused random fully-black frames
          (the "flicker"). SMAA smooths edges instead, without that bug. */}
      <EffectComposer multisampling={0}>
        {/* Threshold above the stars' brightness so only the orb glows */}
        <Bloom intensity={0.55} luminanceThreshold={0.62} luminanceSmoothing={0.2} mipmapBlur />
        <Vignette eskil={false} offset={0.2} darkness={0.75} />
        <SMAA />
      </EffectComposer>
    </Canvas>
  );
}
