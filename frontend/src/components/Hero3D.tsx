import React, { useRef, useMemo, useState, useEffect, Suspense } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'

export interface Hero3DProps {
  className?: string
  height?: string | number
  width?: string | number
  interactive?: boolean
  showParticles?: boolean
}

/**
 * Checks whether WebGL is supported by the current browser context.
 */
function checkWebGLSupport(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    return Boolean(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    )
  } catch {
    return false
  }
}

/**
 * High-performance hook to check user's reduced-motion preference.
 */
function usePrefersReducedMotion(): boolean {
  const [reducedMotion, setReducedMotion] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReducedMotion(mediaQuery.matches)

    const handler = (event: MediaQueryListEvent) => setReducedMotion(event.matches)
    mediaQuery.addEventListener('change', handler)
    return () => mediaQuery.removeEventListener('change', handler)
  }, [])

  return reducedMotion
}

/**
 * Procedural orbiting nodes that represent interconnected knowledge assets.
 */
function SatelliteNodes({ reducedMotion }: { reducedMotion: boolean }) {
  const satellitesRef = useRef<THREE.Group>(null)

  const nodes = useMemo(() => {
    const items = []
    const count = 7
    const radius = 2.1
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2
      const yOffset = Math.sin(i * 1.7) * 0.5
      items.push({
        position: [
          Math.cos(angle) * radius,
          yOffset,
          Math.sin(angle) * radius,
        ] as [number, number, number],
        scale: 0.08 + (i % 3) * 0.03,
        color: i % 2 === 0 ? '#d0c4c0' : '#a20903',
      })
    }
    return items
  }, [])

  useFrame((state, delta) => {
    if (!satellitesRef.current || reducedMotion) return
    satellitesRef.current.rotation.y += delta * 0.15
    satellitesRef.current.rotation.x = Math.sin(state.clock.elapsedTime * 0.4) * 0.1
  })

  return (
    <group ref={satellitesRef}>
      {nodes.map((node, idx) => (
        <mesh key={idx} position={node.position} scale={node.scale}>
          <octahedronGeometry args={[1, 0]} />
          <meshStandardMaterial
            color={node.color}
            emissive={node.color}
            emissiveIntensity={0.8}
            roughness={0.2}
            metalness={0.9}
          />
        </mesh>
      ))}
    </group>
  )
}

/**
 * The core procedural 3D sculpture:
 * An intricate multifaceted diamond/icosahedron core with glowing inner lattice,
 * surrounded by counter-rotating metallic orbital rings.
 */
function KnowledgeCore({ reducedMotion, interactive }: { reducedMotion: boolean; interactive: boolean }) {
  const rootGroupRef = useRef<THREE.Group>(null)
  const coreMeshRef = useRef<THREE.Mesh>(null)
  const innerWireRef = useRef<THREE.Mesh>(null)
  const outerRing1Ref = useRef<THREE.Mesh>(null)
  const outerRing2Ref = useRef<THREE.Mesh>(null)
  const innerRingRef = useRef<THREE.Mesh>(null)

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime

    if (rootGroupRef.current) {
      if (!reducedMotion) {
        // Continuous slow rotation around Y-axis
        rootGroupRef.current.rotation.y += delta * 0.35

        // Subtle organic floating movement on Y axis
        rootGroupRef.current.position.y = Math.sin(t * 1.3) * 0.14

        // Subtle tilt oscillation
        rootGroupRef.current.rotation.z = Math.sin(t * 0.7) * 0.05
      }

      // Parallax mouse follow when interactive is enabled
      if (interactive && !reducedMotion) {
        const targetRotX = (state.pointer.y * 0.35) + Math.sin(t * 0.5) * 0.06
        const targetRotZ = -state.pointer.x * 0.35
        rootGroupRef.current.rotation.x = THREE.MathUtils.lerp(
          rootGroupRef.current.rotation.x,
          targetRotX,
          0.06
        )
        rootGroupRef.current.rotation.z = THREE.MathUtils.lerp(
          rootGroupRef.current.rotation.z,
          targetRotZ,
          0.06
        )
      }
    }

    if (!reducedMotion) {
      // Counter-rotating orbital rings
      if (outerRing1Ref.current) {
        outerRing1Ref.current.rotation.x += delta * 0.22
        outerRing1Ref.current.rotation.y += delta * 0.18
      }
      if (outerRing2Ref.current) {
        outerRing2Ref.current.rotation.y -= delta * 0.26
        outerRing2Ref.current.rotation.z += delta * 0.16
      }
      if (innerRingRef.current) {
        innerRingRef.current.rotation.z -= delta * 0.3
      }

      // Micro-spin for internal core lattice
      if (innerWireRef.current) {
        innerWireRef.current.rotation.y -= delta * 0.4
        innerWireRef.current.rotation.x += delta * 0.2
      }
    }
  })

  return (
    <group ref={rootGroupRef}>
      {/* 1. Central Faceted Crystal (Obsidian & Ruby Sheen) */}
      <mesh ref={coreMeshRef} scale={1.05}>
        <icosahedronGeometry args={[1, 0]} />
        <meshPhysicalMaterial
          color="#1e1816"
          emissive="#500804"
          emissiveIntensity={0.35}
          roughness={0.12}
          metalness={0.88}
          clearcoat={1.0}
          clearcoatRoughness={0.08}
          reflectivity={0.95}
          flatShading={true}
        />
      </mesh>

      {/* 2. Inner Glowing Knowledge Matrix (Wireframe) */}
      <mesh ref={innerWireRef} scale={1.12}>
        <octahedronGeometry args={[1.05, 1]} />
        <meshStandardMaterial
          color="#e03a2f"
          emissive="#a20903"
          emissiveIntensity={1.5}
          wireframe={true}
          transparent={true}
          opacity={0.65}
        />
      </mesh>

      {/* 3. Primary Orbital Ring (Brushed Platinum/Champagne) */}
      <mesh ref={outerRing1Ref} rotation={[Math.PI / 4, 0, 0]}>
        <torusGeometry args={[1.75, 0.03, 24, 120]} />
        <meshStandardMaterial
          color="#d0c4c0"
          emissive="#3a302d"
          emissiveIntensity={0.2}
          metalness={0.92}
          roughness={0.18}
        />
      </mesh>

      {/* 4. Secondary Counter-Orbital Ring (Crimson / Bronze Metallic) */}
      <mesh ref={outerRing2Ref} rotation={[-Math.PI / 3, Math.PI / 6, 0]}>
        <torusGeometry args={[1.98, 0.024, 24, 120]} />
        <meshStandardMaterial
          color="#b35537"
          emissive="#a20903"
          emissiveIntensity={0.4}
          metalness={0.88}
          roughness={0.24}
        />
      </mesh>

      {/* 5. Equatorial Stabilizer Ring */}
      <mesh ref={innerRingRef} rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[1.45, 0.018, 16, 96]} />
        <meshStandardMaterial
          color="#5b5554"
          metalness={0.95}
          roughness={0.15}
        />
      </mesh>

      {/* 6. Satellite Data Nodes */}
      <SatelliteNodes reducedMotion={reducedMotion} />
    </group>
  )
}

/**
 * Premium Studio Lighting Rig:
 * Key, Fill, Rim, Ambient, and Internal Core Glow.
 */
function StudioLighting() {
  return (
    <>
      {/* Soft warm ambient lighting */}
      <ambientLight color="#241f1c" intensity={0.9} />

      {/* Key Light: High-angle warm white specular light */}
      <directionalLight position={[5, 8, 5]} intensity={2.6} color="#ffffff" />

      {/* Fill Light: Synora crimson fill from lower front-left */}
      <directionalLight position={[-4, -2, 3]} intensity={1.4} color="#a20903" />

      {/* Rim / Kicker Light: Crisp platinum specular edge from behind */}
      <directionalLight position={[0, -5, -6]} intensity={2.0} color="#d0c4c0" />

      {/* Internal Core Radiance: Emanating from within the geometric monolith */}
      <pointLight position={[0, 0, 0]} intensity={3.5} distance={5} color="#e03a2f" />

      {/* Top Specular Accent: Brings out facet highlights */}
      <pointLight position={[2, 4, 1]} intensity={1.8} distance={7} color="#f5ede8" />
    </>
  )
}

/**
 * Fallback Component:
 * Rendered when WebGL is unsupported or encounters an error.
 * Uses an elegant SVG & CSS pulsating glow matching Synora's design language.
 */
export function Hero3DFallback({ className }: { className?: string }) {
  return (
    <div
      className={`hero-3d-fallback ${className || ''}`}
      role="img"
      aria-label="Synora 3D Knowledge Core visualization"
    >
      <div className="hero-3d-fallback-glow" />
      <svg
        className="hero-3d-fallback-svg"
        viewBox="0 0 300 300"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="coreGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#a20903" />
            <stop offset="50%" stopColor="#b35537" />
            <stop offset="100%" stopColor="#2b0d09" />
          </linearGradient>
          <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#d0c4c0" stopOpacity="0.8" />
            <stop offset="50%" stopColor="#5b5554" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#a20903" stopOpacity="0.7" />
          </linearGradient>
        </defs>

        {/* Outer Orbitals */}
        <ellipse cx="150" cy="150" rx="125" ry="55" stroke="url(#ringGrad)" strokeWidth="1.5" transform="rotate(-25 150 150)" />
        <ellipse cx="150" cy="150" rx="135" ry="48" stroke="#a20903" strokeWidth="1.2" strokeDasharray="6 6" opacity="0.6" transform="rotate(35 150 150)" />
        <ellipse cx="150" cy="150" rx="100" ry="95" stroke="#5b5554" strokeWidth="0.8" strokeDasharray="3 4" opacity="0.4" />

        {/* Central Faceted Monolith */}
        <polygon points="150,65 215,105 215,195 150,235 85,195 85,105" stroke="#d0c4c0" strokeWidth="1.5" fill="#141210" opacity="0.8" />
        <polygon points="150,65 150,235 215,195 215,105" fill="url(#coreGrad)" opacity="0.25" />
        <polygon points="150,65 150,235 85,195 85,105" fill="#201c1a" opacity="0.4" />

        {/* Facet Lines */}
        <line x1="150" y1="65" x2="150" y2="235" stroke="#a20903" strokeWidth="1.5" />
        <line x1="85" y1="105" x2="215" y2="195" stroke="#d0c4c0" strokeWidth="0.8" opacity="0.6" />
        <line x1="85" y1="195" x2="215" y2="105" stroke="#d0c4c0" strokeWidth="0.8" opacity="0.6" />

        {/* Inner Core Point */}
        <circle cx="150" cy="150" r="14" fill="#a20903" opacity="0.85" filter="drop-shadow(0 0 12px #a20903)" />
        <circle cx="150" cy="150" r="6" fill="#ffffff" opacity="0.9" />

        {/* Satellite Nodes */}
        <circle cx="48" cy="130" r="4" fill="#d0c4c0" opacity="0.9" />
        <circle cx="258" cy="170" r="5" fill="#a20903" opacity="0.85" />
        <circle cx="190" cy="50" r="3.5" fill="#b35537" opacity="0.75" />
      </svg>
    </div>
  )
}

/**
 * Local Error Boundary for 3D Canvas context failures.
 */
class CanvasErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error: any) {
    console.warn('Hero3D WebGL Canvas failed, gracefully displaying fallback:', error)
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback
    }
    return this.props.children
  }
}

/**
 * Primary Hero3D Export:
 * Embeds the 3D procedural Synora Knowledge Core inside a responsive,
 * accessible, GPU-optimized Three.js Canvas.
 */
export const Hero3D: React.FC<Hero3DProps> = ({
  className = '',
  height = '100%',
  width = '100%',
  interactive = true,
}) => {
  const [hasWebGL, setHasWebGL] = useState<boolean | null>(null)
  const reducedMotion = usePrefersReducedMotion()

  useEffect(() => {
    setHasWebGL(checkWebGLSupport())
  }, [])

  if (hasWebGL === false) {
    return <Hero3DFallback className={className} />
  }

  return (
    <div
      className={`hero-3d-container ${className}`}
      style={{
        height: typeof height === 'number' ? `${height}px` : height,
        width: typeof width === 'number' ? `${width}px` : width,
        position: 'relative',
        overflow: 'hidden',
      }}
      aria-label="Interactive 3D Synora Knowledge Core"
    >
      <CanvasErrorBoundary fallback={<Hero3DFallback className={className} />}>
        <Canvas
          camera={{ position: [0, 0, 4.8], fov: 45, near: 0.1, far: 20 }}
          dpr={[1, 1.5]}
          gl={{
            powerPreference: 'high-performance',
            antialias: true,
            alpha: true,
            stencil: false,
            depth: true,
          }}
          style={{ width: '100%', height: '100%', pointerEvents: interactive ? 'auto' : 'none' }}
        >
          <Suspense fallback={null}>
            <StudioLighting />
            <KnowledgeCore reducedMotion={reducedMotion} interactive={interactive} />
          </Suspense>
        </Canvas>
      </CanvasErrorBoundary>
    </div>
  )
}

export default Hero3D

