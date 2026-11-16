import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'

type Satellite = {
  radius: number
  speed: number
  angle: number
  inclination: number
}

function SpatialScene({ containerRef }: { containerRef: React.RefObject<HTMLDivElement | null> }) {
  const planetSystem = useRef<THREE.Group>(null)
  const planetMesh = useRef<THREE.Mesh>(null)
  const wireMesh = useRef<THREE.Mesh>(null)
  const rings = useRef<Array<THREE.Mesh | null>>([])
  const satellites = useRef<Array<THREE.Mesh | null>>([])
  const particleSystem = useRef<THREE.Points>(null)
  const pointer = useRef({ mouseX: 0, mouseY: 0, targetX: 0, targetY: 0 })

  const satelliteData = useMemo<Satellite[]>(() => Array.from({ length: 8 }, (_, i) => ({
    radius: 8.6 + i * 0.7,
    speed: 0.012 + i * 0.0035,
    angle: (i * Math.PI * 2) / 8,
    inclination: (i * Math.PI) / 4,
  })), [])

  const particlePositions = useMemo(() => {
    const positions = new Float32Array(180 * 3)
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] = (Math.random() - 0.5) * 36
      positions[i + 1] = (Math.random() - 0.5) * 30
      positions[i + 2] = (Math.random() - 0.5) * 22
    }
    return positions
  }, [])

  useEffect(() => {
    const onMouseMove = (event: MouseEvent) => {
      const rect = containerRef.current?.getBoundingClientRect()
      if (!rect) return
      const x = event.clientX - rect.left - rect.width / 2
      const y = event.clientY - rect.top - rect.height / 2
      pointer.current.mouseX = (x / (rect.width / 2)) * 0.5
      pointer.current.mouseY = (y / (rect.height / 2)) * 0.5
    }
    window.addEventListener('mousemove', onMouseMove)
    return () => window.removeEventListener('mousemove', onMouseMove)
  }, [containerRef])

  useFrame(({ clock }) => {
    const elapsedTime = clock.getElapsedTime()
    const current = pointer.current
    current.targetX += (current.mouseX - current.targetX) * 0.05
    current.targetY += (current.mouseY - current.targetY) * 0.05

    if (planetMesh.current) planetMesh.current.rotation.y = elapsedTime * 0.25
    if (wireMesh.current) {
      wireMesh.current.rotation.y = -elapsedTime * 0.15
      wireMesh.current.rotation.x = Math.sin(elapsedTime * 0.3) * 0.1
    }
    if (rings.current[0]) rings.current[0].rotation.z = elapsedTime * 0.3
    if (rings.current[1]) rings.current[1].rotation.z = -elapsedTime * 0.22
    if (rings.current[2]) rings.current[2].rotation.z = elapsedTime * 0.18
    if (planetSystem.current) {
      planetSystem.current.rotation.y = current.targetX * 0.4 + elapsedTime * 0.08
      planetSystem.current.rotation.x = 0.28 + current.targetY * 0.3
    }
    satelliteData.forEach((satellite, i) => {
      satellite.angle += satellite.speed
      const x = Math.cos(satellite.angle) * satellite.radius
      const z = Math.sin(satellite.angle) * satellite.radius
      const y = Math.sin(satellite.angle + satellite.inclination) * (satellite.radius * 0.35)
      satellites.current[i]?.position.set(5.5 + x, 1.5 + y, z)
    })
    if (particleSystem.current) particleSystem.current.rotation.y = elapsedTime * 0.03
  })

  const ringConfig: Array<[number, number, string, number, number]> = [
    [7.8, 8.4, '#55cbea', Math.PI / 2, 0],
    [9.4, 9.7, '#d6bd87', Math.PI / 2.3, 0.35],
    [11, 11.2, '#34d399', Math.PI / 1.7, -0.4],
  ]

  return <>
    <ambientLight color="#0e2825" intensity={2.5} />
    <directionalLight color="#55cbea" intensity={3.5} position={[12, 16, 14]} />
    <directionalLight color="#d6bd87" intensity={2} position={[-14, -8, -10]} />
    <pointLight color="#38bdf8" intensity={2.8} distance={50} position={[0, 0, 12]} />

    <group ref={planetSystem} position={[5.5, 1.5, 0]} rotation={[0.28, 0, -0.15]}>
      <mesh ref={planetMesh}>
        <sphereGeometry args={[6.2, 48, 48]} />
        <meshPhongMaterial color="#071e1a" emissive="#052a25" specular="#6ee7b7" shininess={90} transparent opacity={0.94} />
      </mesh>
      <mesh ref={wireMesh}>
        <icosahedronGeometry args={[6.45, 3]} />
        <meshBasicMaterial color="#38bdf8" wireframe transparent opacity={0.42} />
      </mesh>
      {ringConfig.map(([inner, outer, color, rotX, rotY], i) => <mesh key={i} ref={(element) => { rings.current[i] = element }} rotation={[rotX, rotY, 0]}>
        <ringGeometry args={[inner, outer, 64]} />
        <meshBasicMaterial color={color} side={THREE.DoubleSide} transparent opacity={[0.7, 0.6, 0.4][i]} />
      </mesh>)}
    </group>

    {satelliteData.map((_, i) => <mesh key={i} ref={(element) => { satellites.current[i] = element }}>
      <sphereGeometry args={[0.35, 16, 16]} />
      <meshBasicMaterial color={i % 2 === 0 ? '#fef08a' : '#38bdf8'} />
    </mesh>)}

    <points ref={particleSystem}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[particlePositions, 3]} /></bufferGeometry>
      <pointsMaterial size={0.22} color="#55cbea" transparent opacity={0.65} />
    </points>
  </>
}

export function DashboardSpatialBackdrop() {
  const containerRef = useRef<HTMLDivElement>(null)
  const dpr = useMemo(() => Math.min(window.devicePixelRatio || 1, 2), [])
  return <div ref={containerRef} className="dashboard-spatial-backdrop" aria-hidden="true">
    <Canvas camera={{ position: [0, 0, 24], fov: 45, near: 0.1, far: 1000 }} dpr={dpr} gl={{ alpha: true, antialias: true }}>
      <SpatialScene containerRef={containerRef} />
    </Canvas>
  </div>
}
