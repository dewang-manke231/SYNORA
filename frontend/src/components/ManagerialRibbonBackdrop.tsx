import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'

const RIBBON_COLORS = [0xbfb5fa, 0x8174ce, 0xd8c39d, 0x6a91a8, 0x9f8ce2]

function ManagerialRibbons() {
  const ribbonGroup = useRef<THREE.Group>(null)
  const ribbons = useMemo(() => RIBBON_COLORS.map((color, index) => {
    const points = Array.from({ length: 30 }, (_, pointIndex) => {
      const x = (pointIndex / 29 - 0.5) * 40
      return new THREE.Vector3(x, Math.sin(x * 0.21 + index * 0.9) * 2.4 + (index - 2) * 1.25, Math.cos(x * 0.18 + index * 0.8) * 1.6 + (index - 2) * 0.7)
    })
    const curve = new THREE.CatmullRomCurve3(points)
    curve.curveType = 'centripetal'
    const material = new THREE.MeshPhysicalMaterial({
      color, emissive: color, emissiveIntensity: 0.55, roughness: 0.23, metalness: 0.7,
      clearcoat: 1, transparent: true, opacity: 0.28, depthWrite: false,
    })
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.085 + (index % 2) * 0.025, 7, false), material)
    return { points, curve, mesh, material, offset: index }
  }), [])
  const pointerTarget = useRef(new THREE.Vector2())
  const pointer = useRef(new THREE.Vector2())
  const { size } = useThree()
  const reduceMotion = useMemo(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      pointerTarget.current.set(
        (event.clientX / Math.max(window.innerWidth, 1) - 0.5) * 15,
        (0.5 - event.clientY / Math.max(window.innerHeight, 1)) * 8,
      )
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    return () => window.removeEventListener('pointermove', onPointerMove)
  }, [])

  useEffect(() => () => ribbons.forEach(({ mesh, material }) => { mesh.geometry.dispose(); material.dispose() }), [ribbons])

  useFrame(({ clock }, delta) => {
    if (reduceMotion) return
    const time = clock.elapsedTime
    pointer.current.lerp(pointerTarget.current, 1 - Math.exp(-delta * 2.6))
    const aspect = size.width / Math.max(size.height, 1)
    if (ribbonGroup.current) ribbonGroup.current.scale.x = THREE.MathUtils.clamp(aspect / 1.7, 0.78, 1.45)
    ribbons.forEach((ribbon, index) => {
      const pts = ribbon.points
      const head = pts[pts.length - 1]
      head.lerp(new THREE.Vector3(
        pointer.current.x * 0.72 + Math.sin(time * 0.38 + index) * 5,
        pointer.current.y * 0.55 + Math.cos(time * 0.31 + index * 0.7) * 3.2,
        Math.sin(time * 0.28 + index) * 3,
      ), 1 - Math.exp(-delta * 2.1))
      for (let i = pts.length - 2; i >= 0; i -= 1) pts[i].lerp(pts[i + 1], 1 - Math.exp(-delta * 4.2))
      ribbon.curve.points = pts
      const geometry = new THREE.TubeGeometry(ribbon.curve, 64, 0.085 + (index % 2) * 0.025, 7, false)
      ribbon.mesh.geometry.dispose()
      ribbon.mesh.geometry = geometry
      ribbon.mesh.position.y = Math.sin(time * 0.17 + ribbon.offset) * 0.18
    })
  })

  return <>
    <ambientLight intensity={0.75} />
    <pointLight color={0xa89afa} intensity={2.3} distance={65} position={[-10, 8, 10]} />
    <pointLight color={0xe2c894} intensity={1.5} distance={55} position={[15, -8, 8]} />
    <group ref={ribbonGroup}>{ribbons.map((ribbon, index) => <primitive key={index} object={ribbon.mesh} />)}</group>
  </>
}

/** Manager-only animated backdrop. It sits behind the dashboard and never receives pointer input. */
export function ManagerialRibbonBackdrop() {
  const dpr = useMemo(() => Math.min(window.devicePixelRatio || 1, 1.5), [])
  return <div className="managerial-ribbon-backdrop" aria-hidden="true">
    <Canvas camera={{ position: [0, 0, 30], fov: 48, near: 0.1, far: 100 }} dpr={dpr} gl={{ alpha: true, antialias: true, powerPreference: 'low-power' }}>
      <ManagerialRibbons />
    </Canvas>
  </div>
}
