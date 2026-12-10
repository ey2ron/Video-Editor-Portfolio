import { useEffect, useRef } from 'react'

const softwareTypes = ['Video editing', 'Motion graphics', 'Image editing']

function Tiles({ count }: { count: number }) {
  return Array.from({ length: count }, (_, i) => <div key={i} className="showcase-art" aria-hidden="true" />)
}

function Heading({ id, children }: { id: string; children: string }) {
  return <header><h2 id={id}>{children}</h2></header>
}

export default function Showcase({ inert }: { inert: boolean }) {
  const showcase = useRef<HTMLElement>(null)

  useEffect(() => {
    const section = showcase.current
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (!section || motion.matches || typeof IntersectionObserver === 'undefined') return
    const targets = Array.from(section.querySelectorAll<HTMLElement>('.showcase-category header, .showcase-art'))
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.target.getAttribute('data-reveal') === 'pending') {
          entry.target.setAttribute('data-reveal', 'shown')
          observer.unobserve(entry.target)
        }
      }
    })

    let frame = 0
    const prepare = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (motion.matches) return
        // The browser restores its scroll position after pageshow. Only arm
        // entrances for content still below that restored viewport.
        for (const target of targets) {
          if (target.hasAttribute('data-reveal')) continue
          if (target.getBoundingClientRect().top < window.innerHeight) {
            target.dataset.reveal = 'immediate'
          } else {
            target.dataset.reveal = 'pending'
            observer.observe(target)
          }
        }
      })
    }
    const stopMotion = () => {
      if (!motion.matches) return
      observer.disconnect()
      targets.forEach(target => { target.dataset.reveal = 'immediate' })
    }
    const suspend = () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      targets.forEach(target => {
        if (target.dataset.reveal === 'pending') delete target.dataset.reveal
      })
    }
    window.addEventListener('pagehide', suspend)
    window.addEventListener('pageshow', prepare)
    motion.addEventListener('change', stopMotion)
    if (document.readyState === 'complete') prepare()
    return () => {
      suspend()
      window.removeEventListener('pagehide', suspend)
      window.removeEventListener('pageshow', prepare)
      motion.removeEventListener('change', stopMotion)
      targets.forEach(target => { delete target.dataset.reveal })
    }
  }, [])

  return (
    <section ref={showcase} id="showcase" className="showcase" aria-label="Showcase" inert={inert}>
      <section className="showcase-category reel-gallery" id="reels" aria-labelledby="showcase-reels">
        <Heading id="showcase-reels">Shorts / Vertical / Reels</Heading>
        <div className="showcase-previews reel-strip" role="region" aria-label="Reel previews" tabIndex={0}>
          <Tiles count={6} />
        </div>
      </section>

      <section className="showcase-category featured-gallery" id="ads" aria-labelledby="showcase-ads">
        <Heading id="showcase-ads">Ads</Heading>
        <div className="ad-previews">
          <Tiles count={4} />
        </div>
      </section>

      <section className="showcase-category film-gallery" id="films" aria-labelledby="showcase-films">
        <Heading id="showcase-films">Films</Heading>
        <div className="showcase-previews film-pair"><Tiles count={2} /></div>
      </section>

      <section className="showcase-category gaming-gallery" id="gaming" aria-labelledby="showcase-gaming">
        <div className="gaming-panels">
          <div>
            <Heading id="showcase-gaming">Gaming Highlights</Heading>
            <div className="gaming-grid"><Tiles count={4} /></div>
          </div>
          <div>
            <h3>Final Cuts</h3>
            <div className="outcome-collage"><Tiles count={5} /></div>
          </div>
        </div>
      </section>

      <section className="showcase-category software-section" id="software" aria-labelledby="software-title">
        <Heading id="software-title">Software I Use</Heading>
        <div className="software-layout">
          <div className="showcase-art software-photo" aria-hidden="true" />
          <ul className="software-list">
            {softwareTypes.map(label => (
              <li key={label}>
                <span className="app-placeholder" aria-hidden="true" />
                <span>{label}<span className="sr-only"> app details pending</span></span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="showcase-category setup-section" id="pc-setup" aria-labelledby="pc-title">
        <div className="setup-copy">
          <Heading id="pc-title">PC Specs &amp; Set Up</Heading>
          <dl className="setup-details">
            {['Processor', 'Graphics card', 'Memory', 'Storage', 'Display'].map(label => (
              <div key={label}><dt>{label}</dt><dd><span aria-hidden="true">—</span><span className="sr-only">Details pending</span></dd></div>
            ))}
          </dl>
        </div>
        <div className="showcase-art setup-photo" aria-hidden="true" />
      </section>
    </section>
  )
}
