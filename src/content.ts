export interface Project {
  id: string
  title: string
  category: string
  image: string
  alt: string
  description: string
  video?: string
  showFullVideo?: boolean
  href?: string
}

export const media = (filename: string) =>
  new URL(`${import.meta.env.BASE_URL}media/${filename}`, document.baseURI).href

export const projects: Project[] = [
  {
    id: 'adam-story',
    title: 'ADAM STORY',
    category: 'Short reel',
    image: media('adam-story.jpg'),
    video: media('adam-story.mp4'),
    alt: 'A speaker wearing headphones at a podcast microphone',
    description: 'A short edit from a podcast interview.',
    showFullVideo: true,
  },
  {
    id: 'larsen-muntinlupa',
    title: 'Larsen Muntinlupa',
    category: 'Short reel',
    image: media('larsen-muntinlupa.jpg'),
    video: media('larsen-muntinlupa.mp4'),
    alt: 'Three views of a bright living room with a white sofa and round coffee table',
    description: 'An interior showcase for Alto Contractors in Muntinlupa.',
    showFullVideo: true,
  },
  {
    id: 'reel-bts-alto',
    title: 'REEL BTS ALTO',
    category: 'Short reel',
    image: media('reel-bts-alto.jpg'),
    video: media('reel-bts-alto.mp4'),
    alt: 'A frame from REEL BTS ALTO',
    description: 'A behind-the-scenes reel for Alto.',
    showFullVideo: true,
  },
]

export const galleryCards = Array.from(
  { length: Math.max(16, projects.length) },
  (_, index): Project | null => projects[index] ?? null,
)

export const EMPTY_CARD_COLOR = '#808080'

export const profile = {
  brand: 'Kent Sarmiento',
  suffix: 'Portfolio',
  name: 'Kent Sarmiento',
  email: 'kentsarmiento@gmail.com',
  about: 'Magaling magedit pramis.',
}
