import { useEffect, useRef } from 'react'
import type { MutableRefObject } from 'react'
import { Euler, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import CardPreview from './card-preview'
import { galleryCards } from './content'
import { setCamera, setCardPosition } from './ring-motion'
import type { GalleryState } from './ring-motion'

const CARD_WIDTH = 180
const CARD_HEIGHT = 320

// Use the same Three.js camera and card poses to project ordinary elements
// when the browser cannot create a WebGL renderer.
export default function ProjectedGallery({ state, onHover, onSelect, previewsEnabled }: {
  state: MutableRefObject<GalleryState>
  onHover: (index: number | null) => void
  onSelect: (index: number) => void
  previewsEnabled: boolean
}) {
  const layer = useRef<HTMLDivElement>(null)
  const cards = useRef<(HTMLElement | null)[]>([])
  const press = useRef<{ index: number; x: number; y: number } | null>(null)

  useEffect(() => {
    const host = layer.current
    if (!host) return
    const camera = new PerspectiveCamera(48, 1, 0.1, 60)
    const screen = new Matrix4()
    const viewProjection = new Matrix4()
    const model = new Matrix4()
    const projected = new Matrix4()
    const imageSpace = new Matrix4().set(
      1 / CARD_HEIGHT, 0, 0, -CARD_WIDTH / (2 * CARD_HEIGHT),
      0, -1 / CARD_HEIGHT, 0, 0.5,
      0, 0, 1, 0,
      0, 0, 0, 1,
    )
    const desired = new Vector3()
    const viewSpace = new Vector3()
    const rotation = new Quaternion()
    const euler = new Euler()
    const scale = new Vector3()
    let request = 0
    let lastTime = 0
    let lifted = 0
    let liftIndex: number | null = null
    let width = 0
    let height = 0

    function update(now: number) {
      request = 0
      if (!width || !height) return
      const current = state.current
      const scene = setCamera(camera, current, width / height)
      const elapsed = Math.min(now - lastTime, 42)
      lastTime = now
      if (current.selected !== null) liftIndex = current.selected
      const target = current.selected === null ? 0 : 1
      lifted += (target - lifted) * (1 - Math.exp(-elapsed / 45))
      const moving = Math.abs(target - lifted) > 0.003
      if (!moving) {
        lifted = target
        if (target === 0) liftIndex = null
      }
      screen.set(width / 2, 0, 0, width / 2, 0, -height / 2, 0, height / 2, 0, 0, 1, 0, 0, 0, 0, 1)
      viewProjection.multiplyMatrices(screen, camera.projectionMatrix).multiply(camera.matrixWorldInverse)
      cards.current.forEach((element, index) => {
        if (!element) return
        const pose = setCardPosition(index, scene, desired)
        const lift = liftIndex === index ? lifted : 0
        if (lift > 0) desired.lerp(camera.position, lift * 0.16)
        const depth = -viewSpace.copy(desired).applyMatrix4(camera.matrixWorldInverse).z
        const visible = pose.opacity > 0.008 && depth > 1.05
        element.style.display = visible ? 'block' : 'none'
        if (!visible) return
        element.style.opacity = String(pose.opacity)
        element.style.zIndex = String(Math.max(0, Math.round((25 - depth) * 100)))
        rotation.setFromEuler(euler.set(pose.pitch, pose.yaw, pose.roll, 'YXZ'))
        scale.setScalar(scene.height * pose.scale * (1 + lift * 0.09))
        model.compose(desired, rotation, scale)
        projected.multiplyMatrices(viewProjection, model).multiply(imageSpace)
        element.style.transform = `matrix3d(${projected.elements.map((value) => value.toFixed(7)).join(',')})`
      })
      if (moving) schedule()
    }
    function schedule() {
      if (!request) request = requestAnimationFrame(update)
    }
    const onResize = () => {
      width = host.clientWidth
      height = host.clientHeight
      schedule()
    }
    const observer = new ResizeObserver(onResize)
    observer.observe(host)
    onResize()
    window.addEventListener('kentsar:frame', schedule)
    return () => {
      if (request) cancelAnimationFrame(request)
      observer.disconnect()
      window.removeEventListener('kentsar:frame', schedule)
    }
  }, [state])

  return <div ref={layer} className="projected-gallery">
    {galleryCards.map((project, index) => project ? (
      <button type="button" tabIndex={-1} aria-label={`Open project: ${project.title}`}
        key={project.id} ref={(element) => { cards.current[index] = element }}
        className="projected-card"
        onPointerEnter={(event) => {
          if (event.pointerType === 'touch' || !state.current.finished) return
          onHover(index)
        }}
        onPointerLeave={() => {
          if (state.current.hovered !== index) return
          onHover(null)
        }}
        onMouseDown={(event) => event.preventDefault()}
        onPointerDown={(event) => { press.current = { index, x: event.clientX, y: event.clientY } }}
        onPointerCancel={() => { press.current = null }}
        onClick={(event) => {
          const start = press.current
          press.current = null
          if (state.current.finished && (!event.detail || (start?.index === index &&
            Math.hypot(event.clientX - start.x, event.clientY - start.y) <= 9))) onSelect(index)
        }}>
        <CardPreview project={project} enabled={previewsEnabled} />
      </button>
    ) : (
      <div key={`empty-${index}`} ref={(element) => { cards.current[index] = element }}
        className="projected-card gallery-empty" aria-hidden="true" />
    ))}
  </div>
}
