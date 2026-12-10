import { useEffect, useRef } from 'react'
import type { Project } from './content'

export default function CardPreview({ project, enabled }: { project: Project; enabled: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  const source = project.video

  useEffect(() => {
    const video = ref.current
    if (!video || !source || !enabled || typeof IntersectionObserver === 'undefined') return

    let visible = false
    const syncPlayback = () => {
      if (visible && !document.hidden) {
        if (!video.getAttribute('src')) video.src = source
        if (video.paused) void video.play().catch(() => {})
      } else {
        video.pause()
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRect.width > 0 && entry.intersectionRect.height > 0
      syncPlayback()
    }, { threshold: [0, Number.EPSILON] })
    observer.observe(video)
    document.addEventListener('visibilitychange', syncPlayback)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', syncPlayback)
      video.pause()
    }
  }, [enabled, source])

  return source
    ? <video ref={ref} poster={project.image} preload="none" muted loop playsInline aria-hidden="true" draggable={false} />
    : <img src={project.image} alt="" draggable={false} />
}
