"use client";

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";

export interface ParticleSwarmProps {
  /** 0.0 (clean coherent signal) to 1.0 (heavy fault distortion) */
  faultIntensity?: number;
  /** Incrementing counter triggering an evaluation shockwave pulse */
  pulseKey?: number;
  /** True while FastAPI evaluation request is in flight */
  isEvaluating?: boolean;
  /** Number of main swarm points (default 32,000) */
  particleCount?: number;
  /** Number of ambient background dust particles (default 4,500) */
  dustCount?: number;
  /** Enable subtle OrbitControls zoom/drag (best inside workspace panel) */
  enableOrbit?: boolean;
  /** Optional className for container */
  className?: string;
}

const SWARM_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec2 uMouse;
  uniform float uScroll;
  uniform float uFault;
  uniform float uPulse;
  uniform float uEvaluating;
  uniform float uPixelRatio;

  attribute vec3 aTarget;
  attribute float aColorMix;
  attribute float aSeed;
  attribute float aSize;

  varying float vColorMix;
  varying float vAlpha;
  varying float vFaultGlow;

  // Lightweight deterministic 3D swirl displacement
  vec3 swirlOffset(vec3 p, float t, float seed) {
    float wx = sin(p.y * 1.45 + t * 0.85 + seed * 6.2831);
    float wy = cos(p.z * 1.35 - t * 0.72 + seed * 4.12);
    float wz = sin(p.x * 1.55 + t * 0.95 - seed * 5.01);
    return vec3(wx, wy, wz);
  }

  void main() {
    vColorMix = aColorMix;

    // Smooth morph between helical signal manifold (position) and organic curl attractor (aTarget)
    float morphWave = 0.5 + 0.5 * sin(uTime * 0.22 + uScroll * 2.2);
    float morphFactor = mix(0.18, 0.72, morphWave);
    vec3 basePos = mix(position, aTarget, morphFactor);

    // Organic breathing & undulation
    vec3 flow = swirlOffset(basePos, uTime, aSeed);
    float undulateAmp = 0.22 + uFault * 0.42 + uEvaluating * 0.28;
    vec3 pos = basePos + flow * undulateAmp;

    // Fault scattering & high-frequency jitter when faults are injected or eval pulses
    float jitterFreq = 18.0 + aSeed * 12.0;
    vec3 faultJitter = vec3(
      sin(uTime * jitterFreq + aSeed * 41.0),
      cos(uTime * (jitterFreq * 1.13) + aSeed * 29.0),
      sin(uTime * (jitterFreq * 0.91) + aSeed * 53.0)
    );
    float radialBurst = uFault * 0.85 + uPulse * 1.35;
    vec3 radialDir = normalize(pos + vec3(0.0001));
    pos += radialDir * (radialBurst * (0.25 + 0.75 * aSeed));
    pos += faultJitter * (uFault * 0.14 + uPulse * 0.22);

    // Scroll depth drift
    pos.y += (uScroll - 0.25) * 0.85;
    pos.z += sin(uScroll * 3.14159) * 0.55;

    // Cursor proximity gravity & tangential push force in view-aligned XY plane
    vec3 mouseTarget = vec3(uMouse.x * 3.6, uMouse.y * 2.4, 0.35);
    vec3 toParticle = pos - mouseTarget;
    float distSq = dot(toParticle, toParticle);
    float influence = exp(-distSq * 0.38);
    vec3 tangent = normalize(cross(toParticle + vec3(0.001), vec3(0.0, 0.0, 1.0)));
    pos += normalize(toParticle + vec3(0.001)) * (influence * (0.65 + uPulse * 0.5));
    pos += tangent * (influence * 0.52);

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float sizePulse = 1.0 + uPulse * 0.55 + uFault * 0.28 + influence * 0.45;
    float pointSize = aSize * sizePulse * uPixelRatio * (18.0 / max(1.5, -mvPosition.z));
    gl_PointSize = clamp(pointSize, 1.2, 11.0);

    vFaultGlow = clamp(uFault * 0.85 + uPulse * 0.9 + influence * 0.35, 0.0, 1.0);
    vAlpha = clamp(0.45 + aSeed * 0.45 + influence * 0.25, 0.25, 0.98);
  }
`;

const SWARM_FRAGMENT_SHADER = /* glsl */ `
  varying float vColorMix;
  varying float vAlpha;
  varying float vFaultGlow;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float distSq = dot(uv, uv);
    if (distSq > 0.25) discard;

    // Soft organic dust glow falloff
    float glow = exp(-distSq * 14.0);

    // Exact Usta Agency palette: amber/gold, warm brass, deep cyan/electric blue
    vec3 goldAmber = vec3(0.898, 0.663, 0.235);    // #E5A93C
    vec3 deepAmber = vec3(0.851, 0.467, 0.024);    // #D97706
    vec3 warmBrass = vec3(0.706, 0.325, 0.035);    // #B45309
    vec3 electricBlue = vec3(0.145, 0.388, 0.922); // #2563EB
    vec3 deepCyan = vec3(0.008, 0.518, 0.780);     // #0284C7

    vec3 cyanStream = mix(deepCyan, electricBlue, smoothstep(0.0, 0.45, vColorMix));
    vec3 goldStream = mix(warmBrass, goldAmber, smoothstep(0.45, 1.0, vColorMix));
    vec3 baseColor = mix(cyanStream, goldStream, smoothstep(0.32, 0.68, vColorMix));

    // When fault intensity or eval pulse triggers, shift energy toward glowing amber/brass
    vec3 faultShift = mix(deepAmber, goldAmber, vColorMix);
    vec3 finalColor = mix(baseColor, faultShift, vFaultGlow * 0.72);

    gl_FragColor = vec4(finalColor * (0.95 + glow * 0.65), glow * vAlpha);
  }
`;

const DUST_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aSize;
  attribute float aSeed;
  varying float vAlpha;

  void main() {
    vec3 pos = position;
    pos.x += sin(uTime * 0.08 + aSeed * 12.0) * 0.35;
    pos.y += cos(uTime * 0.07 + aSeed * 9.0) * 0.35;
    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = clamp(aSize * uPixelRatio * (14.0 / max(2.0, -mvPosition.z)), 1.0, 4.5);
    vAlpha = 0.22 + 0.35 * (0.5 + 0.5 * sin(uTime * 0.6 + aSeed * 30.0));
  }
`;

const DUST_FRAGMENT_SHADER = /* glsl */ `
  varying float vAlpha;
  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = dot(uv, uv);
    if (d > 0.25) discard;
    float glow = exp(-d * 18.0);
    vec3 dustTint = vec3(0.84, 0.78, 0.68);
    gl_FragColor = vec4(dustTint, glow * vAlpha);
  }
`;

function seededUnit(index: number, salt: number): number {
  const x = Math.sin((index + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function SwarmPointsMesh({
  particleCount,
  dustCount,
  faultIntensity,
  pulseKey,
  isEvaluating,
  pointerRef,
  scrollRef,
}: {
  particleCount: number;
  dustCount: number;
  faultIntensity: number;
  pulseKey: number;
  isEvaluating: boolean;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
  scrollRef: React.MutableRefObject<number>;
}) {
  const groupRef = useRef<THREE.Group | null>(null);
  const pulseValueRef = useRef(0);
  const lastPulseKeyRef = useRef(pulseKey);
  const smoothMouseRef = useRef(new THREE.Vector2(0, 0));
  const smoothFaultRef = useRef(faultIntensity);

  // Build deterministic 32k+ BufferGeometry for organic morphing manifolds
  const { swarmGeometry, dustGeometry } = useMemo(() => {
    const positions = new Float32Array(particleCount * 3);
    const targets = new Float32Array(particleCount * 3);
    const colorMix = new Float32Array(particleCount);
    const seeds = new Float32Array(particleCount);
    const sizes = new Float32Array(particleCount);

    for (let i = 0; i < particleCount; i++) {
      const u = seededUnit(i, 1);
      const v = seededUnit(i, 2);
      const w = seededUnit(i, 3);
      const rJitter = (seededUnit(i, 4) - 0.5) * 0.55;

      // Primary Manifold: Twisted toroidal signal ribbon / double helix loop
      const t = u * Math.PI * 2.0;
      const phi = v * Math.PI * 2.0;
      const majorR = 2.05 + 0.35 * Math.sin(3.0 * t);
      const minorR = 0.52 + 0.28 * w + rJitter * 0.35;
      const twist = t * 2.5 + phi;

      const x1 = (majorR + minorR * Math.cos(twist)) * Math.cos(t);
      const y1 = minorR * Math.sin(twist) + 0.45 * Math.sin(2.0 * t);
      const z1 = (majorR + minorR * Math.cos(twist)) * Math.sin(t);

      positions[i * 3] = x1;
      positions[i * 3 + 1] = y1;
      positions[i * 3 + 2] = z1;

      // Secondary Morph Manifold: Flowing cosmic butterfly / curl shell
      const theta = u * Math.PI * 4.0;
      const rad = 1.45 + 1.25 * Math.pow(v, 0.7) + rJitter * 0.45;
      const x2 = Math.sin(theta) * rad * (1.0 + 0.35 * Math.cos(phi));
      const y2 = Math.cos(theta * 0.5) * 1.45 + (w - 0.5) * 0.9;
      const z2 = Math.cos(theta) * rad * Math.sin(phi * 0.8 + 0.4);

      targets[i * 3] = x2;
      targets[i * 3 + 1] = y2;
      targets[i * 3 + 2] = z2;

      colorMix[i] = u * 0.72 + w * 0.28;
      seeds[i] = seededUnit(i, 5);
      sizes[i] = 1.3 + seededUnit(i, 6) * 2.4;
    }

    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    sGeo.setAttribute("aTarget", new THREE.BufferAttribute(targets, 3));
    sGeo.setAttribute("aColorMix", new THREE.BufferAttribute(colorMix, 1));
    sGeo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
    sGeo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));

    // Ambient starry space dust
    const dustPos = new Float32Array(dustCount * 3);
    const dustSeeds = new Float32Array(dustCount);
    const dustSizes = new Float32Array(dustCount);

    for (let i = 0; i < dustCount; i++) {
      const rx = (seededUnit(i, 11) - 0.5) * 20.0;
      const ry = (seededUnit(i, 12) - 0.5) * 14.0;
      const rz = (seededUnit(i, 13) - 0.5) * 16.0 - 2.0;
      dustPos[i * 3] = rx;
      dustPos[i * 3 + 1] = ry;
      dustPos[i * 3 + 2] = rz;
      dustSeeds[i] = seededUnit(i, 14);
      dustSizes[i] = 0.8 + seededUnit(i, 15) * 1.9;
    }

    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    dGeo.setAttribute("aSeed", new THREE.BufferAttribute(dustSeeds, 1));
    dGeo.setAttribute("aSize", new THREE.BufferAttribute(dustSizes, 1));

    return { swarmGeometry: sGeo, dustGeometry: dGeo };
  }, [particleCount, dustCount]);

  useEffect(() => {
    return () => {
      swarmGeometry.dispose();
      dustGeometry.dispose();
    };
  }, [swarmGeometry, dustGeometry]);

  const swarmMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SWARM_VERTEX_SHADER,
        fragmentShader: SWARM_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uMouse: { value: new THREE.Vector2(0, 0) },
          uScroll: { value: 0 },
          uFault: { value: faultIntensity },
          uPulse: { value: 0 },
          uEvaluating: { value: 0 },
          uPixelRatio: { value: 1 },
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const dustMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: DUST_VERTEX_SHADER,
        fragmentShader: DUST_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: 1 },
        },
      }),
    []
  );

  useEffect(() => {
    return () => {
      swarmMaterial.dispose();
      dustMaterial.dispose();
    };
  }, [swarmMaterial, dustMaterial]);

  useFrame((state, delta) => {
    if (lastPulseKeyRef.current !== pulseKey) {
      lastPulseKeyRef.current = pulseKey;
      pulseValueRef.current = 1.0;
    }

    pulseValueRef.current = Math.max(0, pulseValueRef.current - delta * 0.72);
    smoothFaultRef.current = THREE.MathUtils.lerp(
      smoothFaultRef.current,
      faultIntensity,
      Math.min(1, delta * 3.5)
    );
    smoothMouseRef.current.x = THREE.MathUtils.lerp(
      smoothMouseRef.current.x,
      pointerRef.current.x,
      Math.min(1, delta * 5.0)
    );
    smoothMouseRef.current.y = THREE.MathUtils.lerp(
      smoothMouseRef.current.y,
      pointerRef.current.y,
      Math.min(1, delta * 5.0)
    );

    const dpr = Math.min(state.gl.getPixelRatio(), 2);
    const elapsed = state.clock.elapsedTime;

    swarmMaterial.uniforms.uTime.value = elapsed;
    swarmMaterial.uniforms.uMouse.value.copy(smoothMouseRef.current);
    swarmMaterial.uniforms.uScroll.value = scrollRef.current;
    swarmMaterial.uniforms.uFault.value = smoothFaultRef.current;
    swarmMaterial.uniforms.uPulse.value = pulseValueRef.current;
    swarmMaterial.uniforms.uEvaluating.value = isEvaluating ? 1.0 : 0.0;
    swarmMaterial.uniforms.uPixelRatio.value = dpr;

    dustMaterial.uniforms.uTime.value = elapsed;
    dustMaterial.uniforms.uPixelRatio.value = dpr;

    if (groupRef.current) {
      const rotSpeed = 0.08 + (isEvaluating ? 0.22 : 0) + smoothFaultRef.current * 0.08;
      groupRef.current.rotation.y += delta * rotSpeed;
      groupRef.current.rotation.x = THREE.MathUtils.lerp(
        groupRef.current.rotation.x,
        0.18 + smoothMouseRef.current.y * 0.16 + scrollRef.current * 0.28,
        Math.min(1, delta * 3.0)
      );
    }
  });

  return (
    <>
      <points geometry={dustGeometry} material={dustMaterial} frustumCulled={false} />
      <group ref={groupRef}>
        <points geometry={swarmGeometry} material={swarmMaterial} frustumCulled={false} />
      </group>
    </>
  );
}

export function ParticleSwarmScene({
  faultIntensity = 0.2,
  pulseKey = 0,
  isEvaluating = false,
  particleCount = 32000,
  dustCount = 4500,
  enableOrbit = false,
  className = "",
}: ParticleSwarmProps) {
  const pointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const scrollRef = useRef<number>(0);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
      pointerRef.current = { x: nx, y: ny };
    };

    const onScroll = () => {
      const maxScroll = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight
      );
      scrollRef.current = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <div className={`h-full w-full bg-[#0A0908] ${className}`}>
      <Canvas
        dpr={[1, 1.75]}
        camera={{ position: [0, 0.2, 6.2], fov: 46, near: 0.1, far: 60 }}
        gl={{
          antialias: false,
          alpha: false,
          powerPreference: "high-performance",
        }}
      >
        <color attach="background" args={["#0A0908"]} />
        <SwarmPointsMesh
          particleCount={particleCount}
          dustCount={dustCount}
          faultIntensity={faultIntensity}
          pulseKey={pulseKey}
          isEvaluating={isEvaluating}
          pointerRef={pointerRef}
          scrollRef={scrollRef}
        />
        {enableOrbit && (
          <OrbitControls
            enablePan={false}
            enableZoom={false}
            rotateSpeed={0.55}
            autoRotate={false}
          />
        )}
      </Canvas>
    </div>
  );
}
