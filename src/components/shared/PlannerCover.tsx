import { useEffect, useRef, useState } from 'react'
import { ACCENTS, coverUrl, useThemeStore } from '@/stores/themeStore'

/** Guardado por sessão: a capa aparece ao abrir o app, não a cada troca de tela. */
export const COVER_SESSION_KEY = 'my-planner-cover-opened'

function alreadyOpened(): boolean {
  try {
    return sessionStorage.getItem(COVER_SESSION_KEY) === '1'
  } catch {
    return true
  }
}

const OPEN_MS = 1100
const TURN_MS = OPEN_MS - 300
/** Momento em que a capa passa de 90°: a partir daí vemos o verso (papel). */
const EDGE_MS = Math.round(TURN_MS * 0.38)

/**
 * Capa da agenda (tela de abertura). Tocar abre o planner com a capa girando pela
 * lombada, como um caderno de verdade. Com "reduzir movimento", apenas some.
 */
export function PlannerCover() {
  const accent = useThemeStore((s) => s.accent)
  const showCover = useThemeStore((s) => s.showCover)
  const [phase, setPhase] = useState<'closed' | 'opening' | 'gone'>(() => (alreadyOpened() ? 'gone' : 'closed'))
  const button = useRef<HTMLButtonElement>(null)
  const theme = ACCENTS.find((a) => a.value === accent) ?? ACCENTS[0]

  useEffect(() => {
    if (phase === 'closed') button.current?.focus()
    if (phase !== 'opening') return
    const id = window.setTimeout(() => setPhase('gone'), OPEN_MS)
    return () => window.clearTimeout(id)
  }, [phase])

  if (!showCover || phase === 'gone') return null

  function open() {
    try {
      sessionStorage.setItem(COVER_SESSION_KEY, '1')
    } catch {
      /* modo privado */
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setPhase(reduce ? 'gone' : 'opening')
  }

  const opening = phase === 'opening'
  const src = coverUrl(theme.value)

  return (
    <div
      className="fixed inset-0 z-[70] grid place-items-center overflow-hidden pb-safe pt-safe transition-opacity duration-500 ease-out"
      style={{ opacity: opening ? 0 : 1, transitionDelay: opening ? '650ms' : '0ms' }}
      data-testid="planner-cover"
    >
      {/* Fundo: cor escura do tema e, por cima, a própria capa desfocada. */}
      <div aria-hidden className="absolute inset-0" style={{ backgroundColor: theme.night }} />
      <div aria-hidden className="absolute inset-0 scale-110 bg-cover bg-center blur-2xl brightness-[0.45]" style={{ backgroundImage: `url(${src})` }} />

      <div className="relative flex flex-col items-center gap-5" style={{ perspective: '2200px' }}>
        <div className="relative h-[min(86dvh,calc((100vw-3rem)*4/3))] aspect-[3/4]">
          {/* "Primeira página" que aparece por trás da capa ao abrir. */}
          <div
            aria-hidden
            className="absolute inset-0 rounded-r-xl bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_31px,var(--border)_31px,var(--border)_32px)] bg-surface shadow-pop"
          />
          {/* A capa gira pela lombada. Ao passar de 90° a imagem dá lugar ao verso (papel),
              sem depender de backface-visibility (instável no WebKit). */}
          <div
            className="absolute inset-0 origin-left transition-transform ease-[cubic-bezier(0.6,0.05,0.3,1)] "
            style={{ transform: opening ? 'rotateY(-165deg)' : 'rotateY(0deg)', transitionDuration: `${TURN_MS}ms` }}
          >
            <button
              ref={button}
              type="button"
              onClick={open}
              disabled={opening}
              aria-label={`Abrir o planner (capa ${theme.label})`}
              className="absolute inset-0 overflow-hidden rounded-l-sm rounded-r-xl shadow-[0_30px_80px_rgb(0_0_0/0.45)] outline-offset-4"
            >
              <img src={src} alt="" className="size-full object-cover" style={{ backgroundColor: theme.light }} draggable={false} />
              {/* Lombada: sombra e brilho do vinco. */}
              <span aria-hidden className="absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-black/35 via-white/10 to-transparent" />
            </button>
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-l-sm rounded-r-xl bg-surface-secondary"
              style={{ opacity: opening ? 1 : 0, transition: `opacity 0s linear ${EDGE_MS}ms` }}
            />
          </div>
        </div>
        <p
          className="text-sm font-medium tracking-wide text-white/85 transition-opacity duration-300"
          style={{ opacity: opening ? 0 : 1 }}
          aria-hidden
        >
          Toque na capa para abrir
        </p>
      </div>
    </div>
  )
}
