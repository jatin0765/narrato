"use client";

// Full-screen 3D background: a realistic Earth (day side, city lights at night,
// moving clouds, glowing atmosphere) with an orbiting Moon. The atmosphere
// pulses while audio is generated and reacts to the playing voice. The Earth
// leans toward the mouse and glows when the cursor is over it.
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { EffectComposer, Bloom, Vignette, SMAA } from "@react-three/postprocessing";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { bus, readLevels } from "@/lib/audioBus";

const R = 1.15; // Earth radius in scene units
const SUN = new THREE.Vector3(-4, 1.6, 4.5).normalize(); // light from the front-left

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

// ── Atmosphere glow (fresnel rim, additive) ──────────────────────
const atmoVert = /* glsl */ `
varying vec3 vN; varying vec3 vV;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const atmoFrag = /* glsl */ `
uniform vec3 uColor; uniform float uPower; uniform float uStrength;
varying vec3 vN; varying vec3 vV;
void main(){
  float f = pow(1.0 - abs(dot(vN, vV)), uPower);
  gl_FragColor = vec4(uColor * f * uStrength, f);
}`;

// Outer glow, seen from inside a slightly bigger sphere: brightest at the
// planet's edge and fading to nothing at the glow's own edge (no hard line).
const glowFrag = /* glsl */ `
uniform vec3 uColor; uniform float uStrength; uniform float uLimb;
varying vec3 vN; varying vec3 vV;
void main(){
  float d = clamp(-dot(vN, vV), 0.0, 1.0);
  float f = pow(clamp(d / uLimb, 0.0, 1.0), 2.4);
  gl_FragColor = vec4(uColor * f * uStrength, f);
}`;

function useTextures() {
  const { gl } = useThree();
  const tex = useLoader(THREE.TextureLoader, [
    "/textures/earth-day.jpg",
    "/textures/earth-night.jpg",
    "/textures/earth-normal.jpg",
    "/textures/earth-specular.jpg",
    "/textures/earth-clouds.png",
    "/textures/moon.jpg",
  ]);
  return useMemo(() => {
    const aniso = gl.capabilities.getMaxAnisotropy(); // keeps the surface sharp at glancing angles
    tex.forEach((t, i) => {
      t.anisotropy = aniso;
      // Colour maps are sRGB; normal/specular maps are data.
      t.colorSpace = i === 2 || i === 3 ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      t.needsUpdate = true;
    });
    const [day, night, normal, specular, clouds, moon] = tex;
    return { day, night, normal, specular, clouds, moon };
  }, [tex, gl]);
}

function Earth() {
  const t = useTextures();
  const tilt = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const cloudRef = useRef<THREE.Mesh>(null);
  const world = useMemo(() => new THREE.Vector3(), []);
  const smooth = useRef({ amp: 0, bass: 0, hover: 0, tx: 0, ty: 0 });

  // Phong material + a small patch so city lights only appear on the night side.
  const surface = useMemo(() => {
    const m = new THREE.MeshPhongMaterial({
      map: t.day,
      normalMap: t.normal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      specularMap: t.specular,
      specular: new THREE.Color("#3a4f66"), // ocean sun-glint: small and crisp, not a blurry patch
      shininess: 55,
      emissiveMap: t.night,
      emissive: new THREE.Color("#ffd29a"),
      emissiveIntensity: 1.25,
    });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uSun = { value: SUN };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWN;")
        .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nvWN = normalize(mat3(modelMatrix) * objectNormal);");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWN;\nuniform vec3 uSun;")
        .replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n totalEmissiveRadiance *= smoothstep(0.1, -0.3, dot(normalize(vWN), uSun));",
        );
    };
    return m;
  }, [t]);

  const atmo = useMemo(
    () => ({
      uColor: { value: new THREE.Color("#4fc3ff") },
      uStrength: { value: 1.1 },
      uLimb: { value: Math.sqrt(1 - 1 / (1.14 * 1.14)) }, // where the planet's edge sits inside the glow shell
    }),
    [],
  );
  const rim = useMemo(
    () => ({
      uColor: { value: new THREE.Color("#7fe3ff") },
      uPower: { value: 4.5 },
      uStrength: { value: 0.45 },
    }),
    [],
  );

  useFrame((state, dt) => {
    if (!tilt.current || !spin.current) return;
    const s = smooth.current;
    const lv = readLevels();
    const gen = bus.generating ? 0.35 + Math.sin(state.clock.elapsedTime * 5) * 0.15 : 0;

    // How close is the mouse to the Earth on screen? (0 = far, 1 = right on it)
    spin.current.getWorldPosition(world).project(state.camera);
    const aspect = state.size.width / state.size.height;
    const dx = (ptr.x - world.x) * aspect;
    const dy = ptr.y - world.y;
    const near = ptr.inside && !reduceMotion() ? THREE.MathUtils.smoothstep(1 - Math.hypot(dx, dy) / 0.9, 0, 1) : 0;

    s.amp = damp(s.amp, Math.max(lv.level * 1.6, gen), 8, dt);
    s.bass = damp(s.bass, lv.bass, 10, dt);
    s.hover = damp(s.hover, near, 4, dt);
    s.tx = damp(s.tx, ptr.inside ? -dy * 0.3 : 0, 3, dt);
    s.ty = damp(s.ty, ptr.inside ? dx * 0.3 : 0, 3, dt);

    tilt.current.rotation.set(s.tx, s.ty, 0);
    spin.current.rotation.y += dt * (0.035 + s.amp * 0.25 + s.hover * 0.04);
    if (cloudRef.current) cloudRef.current.rotation.y += dt * 0.012;
    spin.current.scale.setScalar(1 + s.bass * 0.05 + s.hover * 0.035);

    // Atmosphere breathes with the voice and brightens under the cursor.
    atmo.uStrength.value = 1.1 + s.amp * 2.2 + s.hover * 0.7;
    rim.uStrength.value = 0.45 + s.amp * 0.8 + s.hover * 0.35;
  });

  return (
    <group ref={tilt}>
      {/* 23.4° axial tilt; starts with India facing the viewer */}
      <group rotation={[0, 0, THREE.MathUtils.degToRad(23.4)]}>
        <group ref={spin} rotation={[0, Math.PI, 0]}>
          <mesh material={surface}>
            <sphereGeometry args={[R, 128, 128]} />
          </mesh>
          <mesh ref={cloudRef}>
            <sphereGeometry args={[R * 1.012, 96, 96]} />
            <meshPhongMaterial map={t.clouds} transparent opacity={0.8} depthWrite={false} />
          </mesh>
          {/* Thin haze on the visible edge */}
          <mesh>
            <sphereGeometry args={[R * 1.02, 96, 96]} />
            <shaderMaterial vertexShader={atmoVert} fragmentShader={atmoFrag} uniforms={rim} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        </group>
      </group>
      {/* Outer glow, drawn from the inside so it wraps the planet */}
      <mesh scale={1.14}>
        <sphereGeometry args={[R, 96, 96]} />
        <shaderMaterial vertexShader={atmoVert} fragmentShader={glowFrag} uniforms={atmo} side={THREE.BackSide} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <Moon map={t.moon} />
    </group>
  );
}

const ORBIT = 2.35;

function Moon({ map }: { map: THREE.Texture }) {
  const pivot = useRef<THREE.Group>(null);
  const body = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    if (pivot.current) pivot.current.rotation.y += dt * 0.18;
    if (body.current) body.current.rotation.y += dt * 0.05;
  });
  return (
    <group rotation={[THREE.MathUtils.degToRad(12), 0, THREE.MathUtils.degToRad(-8)]}>
      <group ref={pivot}>
        <mesh ref={body} position={[ORBIT, 0, 0]}>
          <sphereGeometry args={[R * 0.24, 64, 64]} />
          <meshPhongMaterial map={map} shininess={4} />
        </mesh>
      </group>
      {/* Moon's orbit path */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[ORBIT, 0.006, 8, 256]} />
        <meshBasicMaterial color="#19e3c1" transparent opacity={0.28} depthWrite={false} fog={false} />
      </mesh>
    </group>
  );
}

/** A faint outer orbit that swells with the voice. */
function OuterRing() {
  const ring = useRef<THREE.Mesh>(null);
  useFrame((state, dt) => {
    if (!ring.current) return;
    const lv = readLevels().mid;
    ring.current.rotation.z += dt * 0.05;
    ring.current.rotation.x = Math.PI / 2.3 + Math.sin(state.clock.elapsedTime * 0.25) * 0.06;
    ring.current.scale.setScalar(damp(ring.current.scale.x, 1 + lv * 0.3, 6, dt));
  });
  return (
    <mesh ref={ring}>
      <torusGeometry args={[2.95, 0.01, 10, 256]} />
      <meshBasicMaterial color="#ff6b4a" transparent opacity={0.22} depthWrite={false} fog={false} />
    </mesh>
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

function Stars({ count = 1600 }) {
  const pts = useRef<THREE.Points>(null);
  const dot = useDotTexture();
  // Stars live in a flat, wide disc *behind* the Earth and only spin in the
  // screen plane, so none of them ever flies past the camera or pops in and out.
  const positions = useMemo(() => {
    const a = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = Math.sqrt(Math.random()) * 18;
      const th = Math.random() * Math.PI * 2;
      a.set([Math.cos(th) * r, Math.sin(th) * r, -3 - Math.random() * 10], i * 3);
    }
    return a;
  }, [count]);

  useFrame((_, dt) => {
    if (pts.current) pts.current.rotation.z += dt * (0.006 + readLevels().treble * 0.1);
  });

  return (
    <points ref={pts}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial map={dot} size={0.085} color="#dff6ff" transparent opacity={0.55} sizeAttenuation depthWrite={false} fog={false} />
    </points>
  );
}

/** Gentle camera parallax that follows the mouse anywhere on the page. */
function Rig() {
  const { camera } = useThree();
  useFrame((_, dt) => {
    const on = ptr.inside && !reduceMotion();
    camera.position.x = damp(camera.position.x, on ? ptr.x * 0.45 : 0, 2.5, dt);
    camera.position.y = damp(camera.position.y, on ? ptr.y * 0.28 : 0, 2.5, dt);
    camera.lookAt(0, 0, 0);
  });
  return null;
}

/** Earth sits to the right on wide screens, above the content on phones. */
function Stage() {
  const { size } = useThree();
  const wide = size.width / size.height > 1.1;
  return (
    <group position={wide ? [2.0, 0.3, 0] : [0, 1.45, -1]} scale={wide ? 1 : 0.72}>
      <Suspense fallback={null}>
        <Earth />
      </Suspense>
      <OuterRing />
    </group>
  );
}

export default function Scene() {
  usePointer();
  return (
    <Canvas
      className="scene"
      dpr={[1, 2]}
      camera={{ position: [0, 0, 6], fov: 45 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
    >
      <color attach="background" args={["#04060c"]} />
      <ambientLight intensity={0.22} color="#9fb6ff" />
      <directionalLight position={SUN.clone().multiplyScalar(10).toArray()} intensity={2.6} color="#fff6ea" />
      <Stage />
      <Stars />
      <Rig />
      {/* multisampling={0}: MSAA render targets caused random fully-black frames
          (the old "flicker"). SMAA smooths edges instead, without that bug. */}
      <EffectComposer multisampling={0}>
        {/* High threshold: only the atmosphere glows, the planet stays crisp */}
        <Bloom intensity={0.6} luminanceThreshold={0.85} luminanceSmoothing={0.15} mipmapBlur />
        <Vignette eskil={false} offset={0.2} darkness={0.7} />
        <SMAA />
      </EffectComposer>
    </Canvas>
  );
}
