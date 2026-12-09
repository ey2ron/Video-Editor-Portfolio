import { MathUtils, Vector3 } from 'three'
import type { PerspectiveCamera } from 'three'
import { galleryCards } from './content'

export const DEAL_TIME = 2160
export const REVEAL_TIME = 1600
const count = galleryCards.length
const angleStep = 2 * Math.PI / count
const clamp = (value: number) => MathUtils.clamp(value, 0, 1)
const easeOut = (value: number) => 1 - (1 - value) ** 3
const smoothstep = (value: number) => value * value * (3 - 2 * value)
const lookTarget = new Vector3()

export interface GalleryState {
  elapsed: number
  revealAt: number
  progress: number
  selected: number | null
  finished: boolean
  visible: boolean
  hovered: number | null
  orbitAngle: number
  orbitRamp: number
}

export function advanceOrbit(state: GalleryState, delta: number) {
  const step = MathUtils.clamp(delta, 0, 0.05)
  const previous = state.orbitRamp
  state.orbitRamp = Math.min(1, previous + step / 1.5)
  state.orbitAngle = (state.orbitAngle + Math.PI * 2 / 120 * step *
    (smoothstep(previous) + smoothstep(state.orbitRamp)) / 2) % (Math.PI * 2)
}

function ringAngle(state: GalleryState) {
  return state.finished ? state.progress * angleStep * (count - 1) + state.orbitAngle : 0
}

export function setCamera(view: PerspectiveCamera, state: GalleryState, aspect: number) {
  const formation = state.finished ? 1 : clamp(state.elapsed / DEAL_TIME)
  const reveal = state.finished ? 1 : smoothstep(clamp((state.elapsed - state.revealAt) / REVEAL_TIME))
  const narrow = clamp((1.9 - aspect) / 1.2)
  const openingDistance = (7.4 + narrow * 4.8) * Math.max(1, 0.47 / Math.max(0.1, aspect))
  const finalHeight = (3.45 + narrow * 1.05) * 1.25
  // Tangential card edges leave a gap of 20% of the card width.
  const finalRadius = finalHeight * (9 / 16) * 1.2 / (2 * Math.tan(angleStep / 2))
  const radius = MathUtils.lerp(2.55, finalRadius, reveal)
  const turn = -0.64 * (1 - (formation * 0.68 + reveal * 0.32)) ** 2
  const scrollAngle = ringAngle(state)
  const field = MathUtils.lerp(43 + narrow * 9, 48 + narrow * 24, reveal)
  if (view.fov !== field || view.aspect !== aspect) {
    view.fov = field
    view.aspect = aspect
    view.updateProjectionMatrix()
  }
  view.position.set(
    MathUtils.lerp(-0.32, 0.25, formation) * (1 - reveal),
    MathUtils.lerp(openingDistance * MathUtils.lerp(0.75, 0.81, formation), 0.24, reveal),
    MathUtils.lerp(openingDistance, (4.35 + narrow * 2.95) * finalRadius / 8, reveal),
  )
  lookTarget.set(0, MathUtils.lerp(0, -0.12, reveal), 0)
  view.lookAt(lookTarget)
  view.rotateZ(MathUtils.lerp(-0.31, -0.19, formation) * (1 - reveal))
  view.updateMatrixWorld()
  return { formation, reveal, radius, scrollAngle, turn, height: MathUtils.lerp(1.28, finalHeight, reveal) }
}

export function setCardPosition(index: number, scene: ReturnType<typeof setCamera>, position: Vector3) {
  const delay = index / Math.max(count - 1, 1) * 0.76
  const arrival = clamp((scene.formation - delay) / 0.24)
  const entry = 1 - easeOut(arrival)
  // A small overshoot in the tilt gives each card a soft landing in its slot.
  const lean = 2.12 * (1 - arrival) ** 3 - 1.12 * (1 - arrival) ** 2
  const angle = index * angleStep + scene.turn - scene.scrollAngle - entry * angleStep * 0.67
  const distance = scene.radius + entry * 0.48
  position.set(Math.sin(angle) * distance, entry * 0.68, -Math.cos(angle) * distance)
  return {
    pitch: -0.16 * (1 - scene.reveal) - lean * 0.36,
    yaw: -angle + Math.PI * (1 - scene.reveal),
    roll: lean * 0.34,
    scale: 1 - entry * 0.26,
    opacity: smoothstep(clamp(arrival / 0.36)),
  }
}
