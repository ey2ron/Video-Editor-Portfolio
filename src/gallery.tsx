import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Component, useEffect, useMemo, useRef } from 'react'
import type { MutableRefObject, ReactNode } from 'react'
import {
  CanvasTexture, DoubleSide, Frustum, Group, LinearFilter, MathUtils, Matrix4, MeshBasicMaterial,
  PerspectiveCamera, Shape, ShapeGeometry, SRGBColorSpace, Vector3, VideoTexture,
} from 'three'
import { EMPTY_CARD_COLOR, galleryCards, projects } from './content'
import { setCamera, setCardPosition } from './ring-motion'
import type { GalleryState } from './ring-motion'

interface SceneProps {
  state: MutableRefObject<GalleryState>
  posters: HTMLImageElement[]
  onHover: (index: number | null) => void
  onSelect: (index: number) => void
  onFailure: (reason?: string) => void
}

const CARD_WIDTH = 9 / 16

function updatePreviewFrustum(frustum: Frustum, matrix: Matrix4, camera: PerspectiveCamera,
  canvas: HTMLCanvasElement, stage: HTMLElement) {
  const view = canvas.getBoundingClientRect()
  const frame = stage.getBoundingClientRect()
  const left = Math.max(0, view.left, frame.left)
  const top = Math.max(0, view.top, frame.top)
  const right = Math.min(document.documentElement.clientWidth, view.right, frame.right)
  const bottom = Math.min(document.documentElement.clientHeight, view.bottom, frame.bottom)
  const width = right - left
  const height = bottom - top
  if (width <= 0 || height <= 0) return false

  // The stage and viewport can clip the canvas, so use their shared visible area.
  matrix.set(
    view.width / width, 0, 0, (view.left + view.right - left - right) / width,
    0, view.height / height, 0, (top + bottom - view.top - view.bottom) / height,
    0, 0, 1, 0,
    0, 0, 0, 1,
  )
  frustum.setFromProjectionMatrix(matrix.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse))
  return true
}

function isCardInView(card: Group, frustum: Frustum, corners: Vector3[]) {
  card.updateWorldMatrix(true, false)
  corners.forEach((corner, index) => {
    corner.set(index % 2 ? CARD_WIDTH / 2 : -CARD_WIDTH / 2, index < 2 ? -0.5 : 0.5, 0)
      .applyMatrix4(card.matrixWorld)
  })
  return frustum.planes.every((plane) => corners.some((corner) => plane.distanceToPoint(corner) > 0))
}

function pausePreview(preview: { element: HTMLVideoElement; playing: boolean; request: number }) {
  preview.playing = false
  preview.element.cancelVideoFrameCallback?.(preview.request)
  preview.element.pause()
}

function createCardGeometry() {
  const width = CARD_WIDTH
  const halfWidth = width / 2
  const halfHeight = 0.5
  // The projected gallery uses 180 × 320 px cards with a 20 px radius.
  const radius = 20 / 320
  const x = halfWidth - radius
  const y = halfHeight - radius
  const shape = new Shape()
  shape.absarc(x, -y, radius, -Math.PI / 2, 0)
  shape.absarc(x, y, radius, 0, Math.PI / 2)
  shape.absarc(-x, y, radius, Math.PI / 2, Math.PI)
  shape.absarc(-x, -y, radius, Math.PI, Math.PI * 1.5)
  shape.closePath()

  const geometry = new ShapeGeometry(shape, 4)
  const positions = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  for (let index = 0; index < uv.count; index++) {
    uv.setXY(index, positions.getX(index) / width + 0.5, positions.getY(index) + 0.5)
  }
  return geometry
}

function createPoster(image: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  canvas.width = 360
  canvas.height = 640
  const context = canvas.getContext('2d')
  if (!context) throw new Error('A 2D drawing context is unavailable.')
  context.fillStyle = '#232a3a'
  context.fillRect(0, 0, 360, 640)
  if (image.naturalWidth) {
    const scale = Math.max(360 / image.naturalWidth, 640 / image.naturalHeight)
    const width = image.naturalWidth * scale
    const height = image.naturalHeight * scale
    context.drawImage(image, (360 - width) / 2, (640 - height) / 2, width, height)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function Ring({ state, posters, onHover, onSelect, onFailure }: SceneProps) {
  const cards = useRef<(Group | null)[]>([])
  const press = useRef<{ index: number; x: number; y: number } | null>(null)
  const { camera, gl, invalidate, size } = useThree()
  const geometry = useMemo(createCardGeometry, [])
  const textures = useMemo(() => posters.map(createPoster), [posters])
  const materials = useMemo(() => galleryCards.map((project, index) => new MeshBasicMaterial({
    map: textures[index] ?? null,
    color: project ? '#fff' : EMPTY_CARD_COLOR,
    transparent: true, side: DoubleSide, toneMapped: false,
  })), [textures])
  const previews = useMemo(() => projects.map((project) => {
    if (!project.video) return null
    const element = document.createElement('video')
    element.preload = 'none'
    element.muted = true
    element.loop = true
    element.playsInline = true
    return {
      url: project.video, element, texture: null as VideoTexture | null,
      playing: false, request: 0, opacity: 0,
    }
  }), [])
  const videoMaterials = useMemo(() => projects.map(() => new MeshBasicMaterial({
    transparent: true, opacity: 0, depthWrite: false, toneMapped: false,
  })), [])
  const desired = useMemo(() => new Vector3(), [])
  const previewFrustum = useMemo(() => new Frustum(), [])
  const previewMatrix = useMemo(() => new Matrix4(), [])
  const previewCorners = useMemo(() => Array.from({ length: 4 }, () => new Vector3()), [])
  const stage = useMemo(() => gl.domElement.closest<HTMLElement>('.stage'), [gl])

  useEffect(() => {
    const tick = () => invalidate()
    const visibilityChanged = () => {
      if (document.hidden) previews.forEach((preview) => { if (preview?.playing) pausePreview(preview) })
      tick()
    }
    const lost = (event: Event) => { event.preventDefault(); onFailure('WebGL context lost') }
    gl.domElement.addEventListener('webglcontextlost', lost)
    window.addEventListener('scroll', tick, { passive: true })
    window.addEventListener('kentsar:frame', tick)
    document.addEventListener('visibilitychange', visibilityChanged)
    const videoListeners = previews.map((preview, index) => {
      if (!preview) return () => {}
      const frameReady = () => {
        if (!preview.playing) return
        if (!preview.texture) {
          preview.texture = new VideoTexture(preview.element)
          preview.texture.colorSpace = SRGBColorSpace
          preview.texture.minFilter = LinearFilter
        }
        const material = videoMaterials[index]
        material.map = preview.texture
        material.needsUpdate = true
        const drawFrame = () => {
          if (!preview.playing) return
          invalidate()
          preview.request = preview.element.requestVideoFrameCallback?.(drawFrame) ?? 0
        }
        preview.element.cancelVideoFrameCallback?.(preview.request)
        preview.request = preview.element.requestVideoFrameCallback?.(drawFrame) ?? 0
        invalidate()
      }
      preview.element.addEventListener('playing', frameReady)
      return () => {
        preview.element.removeEventListener('playing', frameReady)
        pausePreview(preview)
        preview.element.removeAttribute('src')
        preview.element.load()
        preview.texture?.dispose()
      }
    })
    invalidate()
    return () => {
      gl.domElement.removeEventListener('webglcontextlost', lost)
      window.removeEventListener('scroll', tick)
      window.removeEventListener('kentsar:frame', tick)
      document.removeEventListener('visibilitychange', visibilityChanged)
      gl.domElement.style.cursor = ''
      videoListeners.forEach((dispose) => dispose())
      materials.forEach((material) => material.dispose())
      textures.forEach((texture) => texture.dispose())
    }
  }, [gl, invalidate, materials, onFailure, previews, textures, videoMaterials])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => videoMaterials.forEach((material) => material.dispose()), [videoMaterials])

  useFrame((_, delta) => {
    const { finished, selected } = state.current
    const view = camera as PerspectiveCamera
    const scene = setCamera(view, state.current, size.width / Math.max(size.height, 1))
    const canPlay = stage && state.current.visible && !document.hidden && selected === null &&
      updatePreviewFrustum(previewFrustum, previewMatrix, view, gl.domElement, stage)
    let needsFrame = !finished

    for (let index = 0; index < galleryCards.length; index++) {
      const card = cards.current[index]
      if (!card) continue
      const pose = setCardPosition(index, scene, desired)
      const lifted = selected === index
      card.visible = pose.opacity > 0.008
      card.rotation.set(pose.pitch, pose.yaw, pose.roll, 'YXZ')
      const targetScale = scene.height * pose.scale * (lifted ? 1.09 : state.current.hovered === index ? 1.035 : 1)
      if (lifted) desired.lerp(view.position, 0.16)
      if (!finished || !card.userData.initialized) {
        card.position.copy(desired)
        card.scale.setScalar(targetScale)
        card.userData.initialized = finished
      } else {
        // Scroll poses land on the current scroll angle immediately. Only card lift is eased.
        if (selected === null && !card.userData.lifting) card.position.copy(desired)
        else card.position.lerp(desired, 1 - Math.exp(-delta * 19))
        const positionInMotion = card.position.distanceToSquared(desired) > 0.00004
        card.userData.lifting = lifted || positionInMotion
        const scale = MathUtils.damp(card.scale.x, targetScale, 19, delta)
        card.scale.setScalar(scale)
        needsFrame ||= positionInMotion || Math.abs(scale - targetScale) > 0.001
      }
      materials[index].opacity = pose.opacity
      const preview = previews[index]
      if (preview) {
        const shouldPlay = canPlay && card.visible && isCardInView(card, previewFrustum, previewCorners)
        if (shouldPlay && !preview.playing) {
          preview.playing = true
          if (!preview.element.getAttribute('src')) preview.element.src = preview.url
          void preview.element.play().catch(() => {})
        } else if (!shouldPlay && preview.playing) {
          pausePreview(preview)
        }
        const material = videoMaterials[index]
        const target = shouldPlay && material.map && !preview.element.paused ? 1 : 0
        preview.opacity = MathUtils.damp(preview.opacity, target, 16, delta)
        material.opacity = preview.opacity * pose.opacity
        material.visible = preview.opacity > 0.005
        needsFrame ||= Math.abs(target - preview.opacity) > 0.005 || (target === 1 && !preview.element.requestVideoFrameCallback)
      }
    }
    if (needsFrame) invalidate()
  })

  return galleryCards.map((project, index) => (
    <group key={project?.id ?? `empty-${index}`} ref={(group) => { cards.current[index] = group }}>
      <mesh
        geometry={geometry}
        material={materials[index]}
        onPointerOver={(event) => {
          if (!state.current.finished) return
          event.stopPropagation()
          if (!project || event.pointerType === 'touch') return
          onHover(index)
          gl.domElement.style.cursor = 'pointer'
          invalidate()
        }}
        onPointerOut={() => {
          if (state.current.hovered !== index) return
          onHover(null)
          gl.domElement.style.cursor = ''
          invalidate()
        }}
        onPointerDown={(event) => {
          if (!state.current.finished || event.button !== 0) return
          event.stopPropagation()
          press.current = project ? { index, x: event.clientX, y: event.clientY } : null
        }}
        onClick={(event) => {
          if (!project) {
            event.stopPropagation()
            return
          }
          const start = press.current
          press.current = null
          if (!state.current.finished || !start || start.index !== index) return
          if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 9) return
          event.stopPropagation()
          onSelect(index)
        }}
      />
      {previews[index] && <mesh
        geometry={geometry}
        material={videoMaterials[index]}
        position={[0, 0, 0.002]}
        renderOrder={1}
      />}
    </group>
  ))
}

class SceneBoundary extends Component<{ children: ReactNode; onFailure: (reason: string) => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error) { this.props.onFailure(error.message) }
  render() { return this.state.failed ? null : this.props.children }
}

export default function Gallery(props: SceneProps) {
  return (
    <SceneBoundary onFailure={props.onFailure}>
      <Canvas
        aria-hidden="true"
        frameloop="demand"
        dpr={[1, 1.5]}
        flat
        gl={{ alpha: true, antialias: false, powerPreference: 'high-performance' }}
        camera={{ near: 0.1, far: 60 }}
        resize={{ scroll: false }}
      >
        <Ring {...props} />
      </Canvas>
    </SceneBoundary>
  )
}
