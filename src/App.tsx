import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, RefObject } from 'react'
import { flushSync } from 'react-dom'
import CardPreview from './card-preview'
import Gallery from './gallery'
import ProjectedGallery from './projected-gallery'
import Showcase from './showcase'
import profileAvatar from './assets/profile-avatar.jpg'
import { advanceOrbit, DEAL_TIME, REVEAL_TIME } from './ring-motion'
import type { GalleryState } from './ring-motion'
import { EMPTY_CARD_COLOR, galleryCards, media, profile, projects } from './content'
import type { Project } from './content'

const LAST = galleryCards.length - 1
const GALLERY_BACKGROUND = media('gasadalur-poster.jpg')
const WATERFALL_LOOP = media('gasadalur-loop.mp4')
const SHOWCASE_POSITION = 'portfolio:showcase-position'
const socialIcons = {
  Instagram: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="17.5" cy="6.5" r="1.25" />
    </>
  ),
  Facebook: <path d="M14 22v-9h3l.5-3.5H14V7.3c0-1 .3-1.8 1.8-1.8h1.9V2.4c-.3 0-1.5-.2-2.8-.2-2.9 0-4.9 1.8-4.9 5v2.3H7V13h3v9z" />,
  LinkedIn: <path d="M6.2 8.3a2 2 0 1 1 0-4 2 2 0 0 1 0 4zM4.5 10h3.4v10H4.5zm5.6 0h3.3v1.4h.1a3.6 3.6 0 0 1 3.2-1.7c3.4 0 4 2.2 4 5V20h-3.4v-4.7c0-1.1 0-2.6-1.6-2.6s-1.9 1.2-1.9 2.5V20h-3.7z" />,
  YouTube: <path fillRule="evenodd" d="M22 7.1c-.2-.9-.9-1.6-1.8-1.8C18.6 4.9 12 4.9 12 4.9s-6.6 0-8.2.4c-.9.2-1.6.9-1.8 1.8a34 34 0 0 0 0 9.8c.2.9.9 1.6 1.8 1.8 1.6.4 8.2.4 8.2.4s6.6 0 8.2-.4c.9-.2 1.6-.9 1.8-1.8a34 34 0 0 0 0-9.8zM10 15.4l5.7-3.4L10 8.6z" />,
}
const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
const frame = () => window.dispatchEvent(new Event('kentsar:frame'))
const clamp = (value: number) => Math.max(0, Math.min(1, value))

function readImage(url: string, ready: () => void) {
  return new Promise<HTMLImageElement>((resolve) => {
    const image = new Image()
    image.src = url
    void image.decode().catch(() => {}).finally(() => {
      ready()
      resolve(image)
    })
  })
}

function ProjectDialog({ project, onClose, immediate, videoRef }: {
  project: Project
  onClose: () => void
  immediate: boolean
  videoRef: RefObject<HTMLVideoElement | null>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const lastFocus = useRef<HTMLElement | null>(null)
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef<number | undefined>(undefined)

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    lastFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    element.showModal()
    closeButton.current?.focus({ preventScroll: true })
    return () => {
      window.clearTimeout(closeTimer.current)
      if (element.open) element.close()
      lastFocus.current?.focus({ preventScroll: true })
    }
  }, [project])

  const dismiss = () => {
    if (closing) return
    videoRef.current?.pause()
    if (immediate) {
      onClose()
      return
    }
    setClosing(true)
    closeTimer.current = window.setTimeout(() => {
      setClosing(false)
      onClose()
    }, 180)
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="project-title"
      className={closing ? 'project-dialog is-closing' : 'project-dialog'}
      onCancel={(event) => { event.preventDefault(); dismiss() }}
      onClick={(event) => { if (event.target === event.currentTarget) dismiss() }}
    >
      <article className="dialog-panel">
        <button className="close-button" ref={closeButton} onClick={dismiss} aria-label="Close project">×</button>
        <div className="dialog-media">
          {project.video
            ? <video className={project.showFullVideo ? 'video-contain' : undefined}
                ref={videoRef} poster={project.image} controls playsInline aria-label={project.title}>
                {project.flacVideo && <source {...project.flacVideo} />}
                <source src={project.video} type="video/mp4" />
              </video>
            : <img src={project.image} alt={project.alt} />}
        </div>
        <div className="dialog-copy">
          <p className="eyebrow">{project.category}</p>
          <h2 id="project-title">{project.title}</h2>
          <p>{project.description}</p>
          {project.href && <a href={project.href}>Visit project</a>}
        </div>
      </article>
    </dialog>
  )
}

export default function App() {
  const [reduced, setReduced] = useState(motion.matches)
  const [webglError, setWebglError] = useState('')
  const [posters, setPosters] = useState<HTMLImageElement[] | null>(null)
  const [percent, setPercent] = useState(0)
  const [showcasePosition] = useState(() => {
    const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
    if (navigation?.type !== 'reload') return 0
    try {
      const saved = JSON.parse(sessionStorage.getItem(SHOWCASE_POSITION) ?? 'null')
      return saved?.url === window.location.href && Number.isFinite(saved.y) ? Number(saved.y) : 0
    } catch {
      return 0
    }
  })
  const [phase, setPhase] = useState<'deal' | 'reveal' | 'ready'>(motion.matches || showcasePosition > 0 || window.scrollY > 12 ? 'ready' : 'deal')
  const [framed, setFramed] = useState(false)
  const [captionIndex, setCaptionIndex] = useState<number | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const section = useRef<HTMLElement>(null)
  const sticky = useRef<HTMLDivElement>(null)
  const stageSlot = useRef<HTMLDivElement>(null)
  const backgroundVideo = useRef<HTMLVideoElement>(null)
  const projectVideo = useRef<HTMLVideoElement>(null)
  const exploreLink = useRef<HTMLAnchorElement>(null)
  const phaseRef = useRef(phase)
  const postersReady = useRef(false)
  const contentsReady = useRef(false)
  const loadedAssets = useRef(0)
  const state = useRef<GalleryState>({
    elapsed: 0, revealAt: Infinity, progress: 0, selected: null,
    finished: phase === 'ready', visible: true,
    hovered: null, orbitAngle: 0, orbitRamp: 0,
  })
  const fallback = reduced || typeof IntersectionObserver === 'undefined'
  const canBrowse = fallback || phase === 'ready'

  useLayoutEffect(() => {
    if (showcasePosition > 0) window.scrollTo(0, showcasePosition)
    const savePosition = () => {
      const bounds = document.getElementById('showcase')?.getBoundingClientRect()
      try {
        if (bounds && bounds.top < window.innerHeight && bounds.bottom > 0) {
          sessionStorage.setItem(SHOWCASE_POSITION, JSON.stringify({ url: window.location.href, y: window.scrollY }))
        } else {
          sessionStorage.removeItem(SHOWCASE_POSITION)
        }
      } catch { /* Keep native scroll restoration when storage is unavailable. */ }
    }
    window.addEventListener('pagehide', savePosition)
    return () => window.removeEventListener('pagehide', savePosition)
  }, [showcasePosition])

  useLayoutEffect(() => {
    if (canBrowse) return
    const html = document.documentElement
    html.classList.add('intro-locked')
    return () => html.classList.remove('intro-locked')
  }, [canBrowse])

  const hoverCard = useCallback((index: number | null) => {
    state.current.hovered = index
    setCaptionIndex(index)
    frame()
  }, [])

  useEffect(() => {
    const video = backgroundVideo.current
    if (!video || fallback) return
    let inView = false
    const syncPlayback = () => {
      if (inView && !document.hidden && selected === null) {
        void video.play().catch(() => {})
      } else {
        video.pause()
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      syncPlayback()
    })
    observer.observe(video)
    document.addEventListener('visibilitychange', syncPlayback)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', syncPlayback)
      video.pause()
    }
  }, [fallback, selected])

  useEffect(() => {
    if (fallback || phase !== 'ready') return
    let request = 0
    let lastTime: number | null = null
    const running = () => state.current.visible && !document.hidden &&
      state.current.selected === null && state.current.hovered === null
    const schedule = () => {
      if (!running()) {
        lastTime = null
        state.current.orbitRamp = 0
        return
      }
      if (!request) request = requestAnimationFrame(tick)
    }
    const tick = (now: number) => {
      request = 0
      if (!running()) { schedule(); return }
      advanceOrbit(state.current, lastTime === null ? 0 : (now - lastTime) / 1000)
      lastTime = now
      frame()
      schedule()
    }
    window.addEventListener('kentsar:frame', schedule)
    const onVisibility = () => { schedule(); frame() }
    document.addEventListener('visibilitychange', onVisibility)
    schedule()
    return () => {
      if (request) cancelAnimationFrame(request)
      state.current.hovered = null
      setCaptionIndex(null)
      state.current.orbitRamp = 0
      window.removeEventListener('kentsar:frame', schedule)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [fallback, phase, webglError])

  const endIntro = useCallback(() => {
    state.current.finished = true
    root.current?.style.setProperty('--intro-sky', '1')
    phaseRef.current = 'ready'
    setPhase('ready')
    frame()
  }, [])
  const handleFailure = useCallback((reason = 'WebGL is unavailable') => setWebglError(reason), [])

  useEffect(() => {
    const checkRenderer = () => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2', { antialias: false })
        if (!probe) handleFailure('WebGL 2 is unavailable')
        else probe.getExtension('WEBGL_lose_context')?.loseContext()
      } catch {
        handleFailure('WebGL 2 could not start')
      }
    }
    const onPreference = () => {
      setReduced(motion.matches)
      if (motion.matches) endIntro()
      else checkRenderer()
    }
    motion.addEventListener('change', onPreference)
    if (!motion.matches) checkRenderer()
    let mounted = true
    const update = () => {
      if (mounted) loadedAssets.current += 1
    }
    const loadPosters = Promise.all(projects.map((project) => readImage(project.image, update)))
      .then((images) => {
        if (!mounted) return
        setPosters(images)
        postersReady.current = true
      })
    void Promise.all([loadPosters, readImage(GALLERY_BACKGROUND, update)]).then(() => {
      if (!mounted) return
      contentsReady.current = true
      frame()
    })
    return () => {
      mounted = false
      motion.removeEventListener('change', onPreference)
    }
  }, [endIntro, handleFailure])

  useEffect(() => {
    if (phaseRef.current === 'ready') return
    let request = 0
    const start = performance.now()
    let lastTick = start
    let displayedPercent = 0
    let reportedPercent = 0
    let dealAt: number | null = null
    function tick(now: number) {
      if (phaseRef.current === 'ready') return
      if (dealAt === null && (postersReady.current || now >= start + 1800)) dealAt = now
      const elapsed = dealAt === null ? 0 : now - dealAt
      state.current.elapsed = elapsed
      if (elapsed >= DEAL_TIME && (contentsReady.current || elapsed > 4200) && phaseRef.current === 'deal') {
        state.current.revealAt = elapsed
        phaseRef.current = 'reveal'
        setPhase('reveal')
      }
      const remainingDeal = phaseRef.current === 'deal'
      const targetPercent = remainingDeal
        ? Math.min(99, 28 * loadedAssets.current / (projects.length + 1) + 72 * clamp(elapsed / DEAL_TIME))
        : 100
      displayedPercent = Math.min(targetPercent, displayedPercent + Math.min(now - lastTick, 75) / 11)
      lastTick = now
      const nextPercent = Math.floor(displayedPercent)
      if (nextPercent !== reportedPercent) {
        reportedPercent = nextPercent
        setPercent(nextPercent)
      }
      if (!remainingDeal) {
        const reveal = clamp((elapsed - state.current.revealAt) / REVEAL_TIME)
        const sky = clamp((reveal - 0.06) / 0.84)
        root.current?.style.setProperty('--intro-sky', String(sky * sky * (3 - 2 * sky)))
        root.current?.style.setProperty('--intro-reveal', String(reveal))
      }
      if (elapsed >= state.current.revealAt + REVEAL_TIME) {
        endIntro()
        return
      }
      frame()
      request = requestAnimationFrame(tick)
    }
    request = requestAnimationFrame(tick)
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') endIntro() }
    window.addEventListener('keydown', escape)
    return () => { cancelAnimationFrame(request); window.removeEventListener('keydown', escape) }
  }, [endIntro])

  useLayoutEffect(() => {
    if (fallback || !section.current || !sticky.current || !stageSlot.current) return
    const track = section.current
    const stage = sticky.current
    const slot = stageSlot.current
    const wordmark = stage.querySelectorAll<HTMLElement>('.studio-brand, .studio-suffix')
    let request = 0
    let openingDistance = 1
    let galleryDistance = 1
    const readScroll = () => {
      request = 0
      const distance = -track.getBoundingClientRect().top
      const opening = clamp(distance / openingDistance)
      const eased = opening * opening * (3 - 2 * opening)
      const ratio = clamp((distance - openingDistance) / galleryDistance)
      track.style.setProperty('--frame-progress', String(eased))
      setFramed(opening === 1)
      state.current.progress = ratio
      track.style.setProperty('--scroll-progress', String(ratio))
      frame()
    }
    const onScroll = () => { if (!request) request = requestAnimationFrame(readScroll) }
    const measure = () => {
      const stageBox = stage.getBoundingClientRect()
      const slotBox = slot.getBoundingClientRect()
      openingDistance = Math.max(1, stage.offsetHeight)
      galleryDistance = Math.max(1, track.offsetHeight - stage.offsetHeight - openingDistance)
      const viewportHeight = document.documentElement.clientHeight
      track.style.setProperty('--frame-top', `${slotBox.top - stageBox.top}px`)
      track.style.setProperty('--frame-right', `${document.documentElement.clientWidth - slotBox.right}px`)
      track.style.setProperty('--frame-bottom', `${viewportHeight - (slotBox.bottom - stageBox.top)}px`)
      track.style.setProperty('--frame-left', `${slotBox.left}px`)
      track.style.setProperty('--landing-lift', `${stageBox.height - viewportHeight}px`)
      wordmark.forEach((part) => {
        part.style.setProperty('--wordmark-top', `${part.getBoundingClientRect().top - stageBox.top}px`)
      })
      onScroll()
    }
    const observer = new ResizeObserver(measure)
    const visibility = new IntersectionObserver(([entry]) => {
      state.current.visible = entry.isIntersecting
      frame()
    })
    observer.observe(track)
    observer.observe(stage)
    observer.observe(slot)
    wordmark.forEach((part) => observer.observe(part))
    const gallery = stage.querySelector('.stage')
    if (gallery) visibility.observe(gallery)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', measure)
    measure()
    cancelAnimationFrame(request)
    readScroll()
    return () => {
      if (request) cancelAnimationFrame(request)
      observer.disconnect()
      visibility.disconnect()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', measure)
    }
  }, [fallback])

  useEffect(() => {
    if (framed && document.activeElement === exploreLink.current) {
      root.current?.querySelector<HTMLAnchorElement>('.studio-name')?.focus({ preventScroll: true })
    }
  }, [framed])

  const select = useCallback((index: number) => {
    if (!galleryCards[index] || state.current.selected !== null) return
    state.current.selected = index
    // Mount the player before the card click's user activation expires.
    flushSync(() => setSelected(index))
    void projectVideo.current?.play().catch(() => {})
    frame()
  }, [])
  const close = useCallback(() => {
    state.current.selected = null
    setSelected(null)
    frame()
  }, [])

  useEffect(() => {
    if (selected === null) return
    document.documentElement.classList.add('dialog-open')
    const host = root.current?.querySelector<HTMLAnchorElement>('.studio-name')
    return () => {
      document.documentElement.classList.remove('dialog-open')
      if (document.activeElement === document.body) {
        const target = host?.closest('[inert]') ? exploreLink.current : host
        target?.focus({ preventScroll: true })
      }
    }
  }, [selected])

  const goToProject = (index: number) => {
    const track = section.current
    const stage = sticky.current
    if (!track || !stage) return
    const openingDistance = stage.offsetHeight
    const distance = track.offsetHeight - stage.offsetHeight - openingDistance
    const offset = window.scrollY + track.getBoundingClientRect().top
    window.scrollTo({ top: offset + openingDistance + distance * index / Math.max(1, LAST), behavior: 'smooth' })
  }
  const returnToGallery = (event: MouseEvent<HTMLAnchorElement>) => {
    if (phase !== 'ready') {
      event.preventDefault()
      endIntro()
      section.current?.scrollIntoView()
    }
  }
  return (
    <div ref={root} className={`portfolio phase-${phase}`}>
      <section id="work" ref={section} className={`track${fallback ? ' track-static' : ''}`}
        style={{ '--gaps': LAST, '--sky': `url("${GALLERY_BACKGROUND}")`, '--empty-card-color': EMPTY_CARD_COLOR } as CSSProperties}
        aria-label="Selected work">
        <div className="sticky-stage" ref={sticky}>
          <header className="masthead">
            <a className="studio-name" href="#work" aria-label={`${profile.brand} ${profile.suffix} home`} onClick={returnToGallery}>
              <span className="studio-brand">{profile.brand}</span>
              <span className="studio-suffix">{profile.suffix}</span>
            </a>
          </header>
          <div className="stage-slot" ref={stageSlot}>
            <div className="stage" data-renderer={fallback ? 'static' : webglError ? 'projected' : 'webgl'} data-webgl-error={webglError || undefined}>
              <div className="stage-view">
                <div className="stage-sky" aria-hidden="true">
                  {!fallback && (
                    <video ref={backgroundVideo} className="waterfall-loop" src={WATERFALL_LOOP}
                      poster={GALLERY_BACKGROUND} muted loop playsInline preload="auto"
                      onError={(event) => { event.currentTarget.hidden = true }} />
                  )}
                </div>
                {!fallback && <div className="canvas-layer">
                  {webglError
                    ? <ProjectedGallery state={state} onHover={hoverCard} onSelect={select} previewsEnabled={selected === null} />
                    : posters && <Gallery state={state} posters={posters} onHover={hoverCard} onSelect={select} onFailure={handleFailure} />}
                </div>}
                {!fallback && <div className="stage-mist" aria-hidden="true" />}
              </div>
              {fallback && (
                <ul className="static-grid" aria-label="All projects">
                  {galleryCards.map((project, index) => project ? (
                    <li key={project.id}>
                      <button type="button" onFocus={() => setCaptionIndex(index)} onBlur={() => setCaptionIndex(null)}
                        onPointerEnter={() => setCaptionIndex(index)} onPointerLeave={() => setCaptionIndex(null)}
                        aria-label={`Open project: ${project.title}`} onClick={() => select(index)}>
                        <CardPreview project={project} enabled={selected === null} />
                      </button>
                    </li>
                  ) : <li key={`empty-${index}`} className="gallery-empty" aria-hidden="true" />)}
                </ul>
              )}
            </div>
          </div>
          <div className="stage-caption" inert={!fallback && !framed}>
            <div className="caption-title">
              <p className="eyebrow">Describe mo dito yung nature of work mo</p>
              <h1>I edit <em>Videos.</em></h1>
            </div>
            <p className="caption-project">{captionIndex !== null && projects[captionIndex].title}</p>
          </div>
          {!fallback && canBrowse && (
            <a className="landing-explore" ref={exploreLink} inert={framed} href="#work" onClick={(event) => { event.preventDefault(); goToProject(0) }}>
              Scroll to explore
            </a>
          )}
          {!canBrowse && (
            <div className="loader">
              <div className="loading-position" role="progressbar" aria-label="Loading project gallery" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                <span className="eyebrow" aria-hidden="true">Preparing the gallery</span>
                <div className="counter" aria-hidden="true">
                  <span>{String(percent).padStart(3, '0')}</span>
                  <span className="percent-sign">%</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
      <Showcase inert={!canBrowse} />
      <section className="about" id="about" aria-labelledby="about-title" inert={!canBrowse}>
        <div className="about-inner">
          <div className="about-portrait">
            <img src={profileAvatar} alt="" width={384} height={384} loading="lazy" />
          </div>
          <div className="about-profile">
            <h2 id="about-title">{profile.name}</h2>
            <p className="eyebrow">{profile.role}</p>
            <p className="about-copy">{profile.about}</p>
            <div id="contact" className="about-contact">
              <a href={`mailto:${profile.email}`}>{profile.email}</a>
              <ul className="about-socials" aria-label="Social profiles">
                {profile.socials.map(({ label, href }) => {
                  const icon = <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{socialIcons[label]}</svg>
                  return (
                    <li key={label}>
                      {href
                        ? <a href={href} aria-label={label}>{icon}</a>
                        : <span title={label}>{icon}<span className="sr-only">{label}</span></span>}
                    </li>
                  )
                })}
              </ul>
              {profile.resumeUrl && <a className="about-resume" href={profile.resumeUrl}>View Résumé</a>}
            </div>
          </div>
        </div>
        <footer><span>{profile.brand} {profile.suffix}</span><a href="#work">Back to work</a></footer>
      </section>
      {selected !== null && (
        <ProjectDialog project={projects[selected]} onClose={close} immediate={reduced} videoRef={projectVideo} />
      )}
    </div>
  )
}
