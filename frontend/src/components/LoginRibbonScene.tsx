import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'

const COLORS = [0xc8bffd, 0x8a7fff, 0xfae2ba, 0x4df0ff, 0xf772ea, 0x6e62e5]

function RibbonStrands() {
  const group = useRef<THREE.Group>(null)
  const pointerTarget = useRef(new THREE.Vector3())
  const pointer = useRef(new THREE.Vector3())
  const cursorLight = useRef<THREE.PointLight>(null)
  const { size, camera } = useThree()
  const reducedMotion = useMemo(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const strands = useMemo(() => COLORS.map((color, index) => {
    const points = Array.from({ length: 32 }, (_, pointIndex) => {
      const t = pointIndex / 31 * 2 - 1
      return new THREE.Vector3(t * 24, Math.sin(t * 3.4 + index) * 2.2 + (index - 2.5) * 0.36, Math.cos(t * 2.5 + index) * 1.8 + (index - 2.5) * 0.7)
    })
    const curve = new THREE.CatmullRomCurve3(points)
    curve.curveType = 'centripetal'
    const radius = 0.09 + (index % 3) * 0.025
    const material = new THREE.MeshPhysicalMaterial({
      color, emissive: color, emissiveIntensity: 1.1, roughness: 0.17, metalness: 0.65,
      clearcoat: 1, clearcoatRoughness: 0.1, transparent: true,
      opacity: index === 2 ? 0.84 : 0.67, depthWrite: false,
    })
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, radius, 8, false), material)
    return {
      points, curve, mesh, radius, material,
      offset: new THREE.Vector3((index - 2.5) * 2.7, Math.sin(index * 1.4) * 1.1, (index - 2.5) * 1.2),
    }
  }), [])

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const x = (event.clientX / Math.max(window.innerWidth, 1)) * 2 - 1
      const y = 1 - (event.clientY / Math.max(window.innerHeight, 1)) * 2
      const position = new THREE.Vector3(x, y, 0.5).unproject(camera)
      const direction = position.sub(camera.position).normalize()
      const distance = -camera.position.z / direction.z
      pointerTarget.current.copy(camera.position).add(direction.multiplyScalar(distance))
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    return () => window.removeEventListener('pointermove', onPointerMove)
  }, [camera])

  useEffect(() => () => {
    strands.forEach(({ mesh, material }) => { mesh.geometry.dispose(); material.dispose() })
  }, [strands])

  useFrame(({ clock }, delta) => {
    const time = clock.elapsedTime
    const aspect = size.width / Math.max(size.height, 1)
    const halfViewHeight = (camera as THREE.PerspectiveCamera).position.z * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2))
    const worldWidth = halfViewHeight * aspect * 2
    if (group.current) group.current.scale.x = Math.min(1, worldWidth / 48)
    if (!reducedMotion) {
      if (pointerTarget.current.lengthSq() < 0.001) {
        pointerTarget.current.set(Math.sin(time * 0.5) * 9, Math.cos(time * 0.42) * 2.2, Math.sin(time * 0.4) * 2)
      }
      pointer.current.lerp(pointerTarget.current, 1 - Math.exp(-delta * 3.4))
    }
    cursorLight.current?.position.set(pointer.current.x, pointer.current.y, 5)

    strands.forEach((strand, index) => {
      if (!reducedMotion) {
        const pts = strand.points
        const head = pts[pts.length - 1]
        const frequency = 0.65 + index * 0.08
        head.lerp(new THREE.Vector3(
          pointer.current.x * 0.52 + strand.offset.x + Math.sin(time * frequency + index) * 2.4,
          pointer.current.y * 0.42 + strand.offset.y + Math.cos(time * (frequency * 0.8) + index) * 1.55,
          pointer.current.z * 0.3 + strand.offset.z + Math.sin(time * 0.7 + index) * 2,
        ), 1 - Math.exp(-delta * 2.8))
        for (let point = pts.length - 2; point >= 0; point -= 1) pts[point].lerp(pts[point + 1], 1 - Math.exp(-delta * 5.8))
        strand.curve.points = pts
        const geometry = new THREE.TubeGeometry(strand.curve, 64, strand.radius * (1 + Math.sin(time * 1.2 + index) * 0.06), 8, false)
        strand.mesh.geometry.dispose()
        strand.mesh.geometry = geometry
      }
    })
  })

  return <>
    <ambientLight intensity={1.1} />
    <pointLight color={0xc8bffd} intensity={3.4} distance={65} position={[-12, 8, 12]} />
    <pointLight color={0xffdfa8} intensity={2.5} distance={65} position={[14, -5, 10]} />
    <pointLight ref={cursorLight} color={0xffffff} intensity={2.8} distance={26} />
    <group ref={group}>
      {strands.map((strand, index) => <primitive key={index} object={strand.mesh} />)}
    </group>
  </>
}

export function LoginRibbonScene() {
  return <div className="login-ribbon-stage" aria-hidden="true">
    <Canvas camera={{ position: [0, 0, 34], fov: 48 }} dpr={[1, 1.5]} gl={{ alpha: true, antialias: true, powerPreference: 'low-power' }}>
      <RibbonStrands />
    </Canvas>
  </div>
}
