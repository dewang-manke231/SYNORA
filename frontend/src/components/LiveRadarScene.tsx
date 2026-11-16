import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'

export type RadarTarget = {
  id: string
  label: string
  severity: 'critical' | 'high' | 'medium' | 'low' | string
}

const RADIUS = 6.15
const severityColor = (severity: string) => severity === 'critical' || severity === 'high' ? '#ff4d57' : severity === 'medium' ? '#ffb547' : '#00f5e9'

function stablePosition(id: string, index: number) {
  let hash = 2166136261
  for (let i = 0; i < id.length; i += 1) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619)
  const angle = (((hash >>> 0) % 360) * Math.PI) / 180
  const distance = 1.4 + (((hash >>> 9) + index * 17) % 390) / 100
  return [Math.cos(angle) * Math.min(distance, RADIUS - 0.45), Math.sin(angle) * Math.min(distance, RADIUS - 0.45)] as const
}

function RadarSurface({ scanning, active, targets }: { scanning: boolean; active: boolean; targets: RadarTarget[] }) {
  const sweep = useRef<THREE.Group>(null)
  const targetMeshes = useRef<Array<THREE.Group | null>>([])
  const reducedMotion = useMemo(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const sweepShape = useMemo(() => {
    const shape = new THREE.Shape()
    shape.moveTo(0, 0)
    shape.lineTo(RADIUS, 0)
    for (let i = 1; i <= 56; i += 1) {
      const angle = -Math.PI * 2 * i / 56
      shape.lineTo(Math.cos(angle) * RADIUS, Math.sin(angle) * RADIUS)
    }
    shape.closePath()
    return new THREE.ShapeGeometry(shape)
  }, [])
  const lineGeometry = useMemo(() => {
    const positions: number[] = []
    for (let i = 0; i < 12; i += 1) {
      const angle = Math.PI * 2 * i / 12
      positions.push(0, 0, 0, Math.cos(angle) * RADIUS, 0, Math.sin(angle) * RADIUS)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    return geometry
  }, [])
  const tickGeometry = useMemo(() => {
    const positions: number[] = []
    for (let i = 0; i < 120; i += 1) {
      const angle = Math.PI * 2 * i / 120
      const inner = i % 10 === 0 ? RADIUS - 0.34 : i % 5 === 0 ? RADIUS - 0.23 : RADIUS - 0.13
      positions.push(Math.cos(angle) * inner, 0, Math.sin(angle) * inner, Math.cos(angle) * RADIUS, 0, Math.sin(angle) * RADIUS)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    return geometry
  }, [])
  const platformGeometry = useMemo(() => {
    const positions: number[] = []
    const segments = 36
    const rings = [1.25, 2.2, 3.05]
    for (const radius of rings) {
      for (let i = 0; i < segments; i += 1) {
        const a = Math.PI * 2 * i / segments
        const b = Math.PI * 2 * (i + 1) / segments
        positions.push(Math.cos(a) * radius, 0, Math.sin(a) * radius, Math.cos(b) * radius, 0, Math.sin(b) * radius)
      }
    }
    for (let i = 0; i < segments; i += 3) {
      const angle = Math.PI * 2 * i / segments
      positions.push(0, 0, 0, Math.cos(angle) * 3.05, 0, Math.sin(angle) * 3.05)
      const next = Math.PI * 2 * ((i + 3) % segments) / segments
      positions.push(Math.cos(angle) * 1.25, 0, Math.sin(angle) * 1.25, Math.cos(next) * 2.2, 0, Math.sin(next) * 2.2)
      positions.push(Math.cos(next) * 2.2, 0, Math.sin(next) * 2.2, Math.cos(angle) * 3.05, 0, Math.sin(angle) * 3.05)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    return geometry
  }, [])

  useEffect(() => () => { sweepShape.dispose(); lineGeometry.dispose(); tickGeometry.dispose(); platformGeometry.dispose() }, [sweepShape, lineGeometry, tickGeometry, platformGeometry])
  useFrame(({ clock }, delta) => {
    if (!reducedMotion && sweep.current && (scanning || active)) sweep.current.rotation.y -= delta * (scanning ? 1.18 : 0.28)
    const t = clock.elapsedTime
    targetMeshes.current.forEach((target, index) => {
      if (target) target.scale.setScalar(reducedMotion ? 1 : 0.86 + (Math.sin(t * 2.5 + index * 1.1) + 1) * 0.12)
    })
  })

  return <>
    <ambientLight intensity={0.8} />
    <pointLight color="#00f5e9" intensity={2.3} distance={18} position={[0, 5, 0]} />
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.06, 0]}>
      <circleGeometry args={[RADIUS + 0.15, 128]} />
      <meshBasicMaterial color="#031414" transparent opacity={0.96} side={THREE.DoubleSide} />
    </mesh>
    {[1.25, 2.5, 3.75, 5, RADIUS].map((radius, i) => <mesh key={radius} rotation={[-Math.PI / 2, 0, 0]}>
      <torusGeometry args={[radius, i === 4 ? 0.024 : 0.011, 5, 120]} />
      <meshBasicMaterial color={i === 4 ? '#00f5e9' : '#12615e'} transparent opacity={i === 4 ? 0.82 : 0.52} />
    </mesh>)}
    <lineSegments geometry={lineGeometry}>
      <lineBasicMaterial color="#0b6560" transparent opacity={0.29} />
    </lineSegments>
    <lineSegments geometry={tickGeometry}>
      <lineBasicMaterial color="#56d9cc" transparent opacity={0.86} />
    </lineSegments>
    <group ref={sweep} position={[0, 0.035, 0]}>
      <mesh geometry={sweepShape} rotation={[-Math.PI / 2, 0, 0]}>
        <meshBasicMaterial color="#00f5e9" transparent opacity={scanning ? 0.12 : active ? 0.065 : 0.025} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh position={[RADIUS / 2, 0, 0]}>
        <boxGeometry args={[RADIUS, 0.025, 0.028]} />
        <meshBasicMaterial color="#91fff5" transparent opacity={scanning ? 0.94 : active ? 0.45 : 0.16} />
      </mesh>
      <pointLight color="#00f5e9" intensity={scanning ? 1.8 : active ? 0.65 : 0.12} distance={2.2} position={[RADIUS * 0.88, 0.08, 0]} />
    </group>
    {targets.slice(0, 64).map((target, index) => {
      const [x, z] = stablePosition(target.id, index)
      const color = severityColor(target.severity)
      return <group key={target.id} ref={(node) => { targetMeshes.current[index] = node }} position={[x, 0.11, z]}>
        <mesh>
          <sphereGeometry args={[0.075, 12, 12]} />
          <meshBasicMaterial color={color} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.13, 0.16, 28]} />
          <meshBasicMaterial color={color} transparent opacity={0.88} side={THREE.DoubleSide} />
        </mesh>
        <pointLight color={color} intensity={0.7} distance={1.2} />
      </group>
    })}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
      <ringGeometry args={[RADIUS + 0.12, RADIUS + 0.16, 128]} />
      <meshBasicMaterial color="#00f5e9" transparent opacity={0.9} side={THREE.DoubleSide} />
    </mesh>
    <mesh position={[0, -0.42, 0]}>
      <cylinderGeometry args={[3.45, 3.9, 0.24, 96, 1, false]} />
      <meshStandardMaterial color="#062423" metalness={0.72} roughness={0.34} transparent opacity={0.94} />
    </mesh>
    <lineSegments geometry={platformGeometry} position={[0, -0.285, 0]}>
      <lineBasicMaterial color="#00f5e9" transparent opacity={0.32} />
    </lineSegments>
    {targets.slice(0, 8).map((target, index) => {
      const [x, z] = stablePosition(target.id, index)
      return <mesh key={`deck-${target.id}`} position={[x * 0.48, -0.25, z * 0.48]}>
        <sphereGeometry args={[0.045, 8, 8]} />
        <meshBasicMaterial color={severityColor(target.severity)} />
      </mesh>
    })}
    {[2.75, 3.15, 3.62].map((r, i) => <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.28 + i * 0.014, 0]}>
      <torusGeometry args={[r, 0.025, 5, 96]} />
      <meshBasicMaterial color={i === 1 ? '#00ffb2' : '#00bcb7'} transparent opacity={0.7} />
    </mesh>)}
    <mesh position={[0, 0.35, 0]}>
      <cylinderGeometry args={[0.025, 0.28, 1.25, 28, 1, true]} />
      <meshBasicMaterial color="#00f5e9" transparent opacity={0.12} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  </>
}

export function LiveRadarScene({ scanning, active, targets }: { scanning: boolean; active: boolean; targets: RadarTarget[] }) {
  return <Canvas className="live-radar-canvas" frameloop={scanning || active ? 'always' : 'demand'} camera={{ position: [0, 10.5, 15], fov: 43, near: 0.1, far: 80 }} dpr={[1, 1.4]} gl={{ alpha: true, antialias: true, powerPreference: 'low-power' }}>
    <RadarSurface scanning={scanning} active={active} targets={targets} />
  </Canvas>
}
