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
      className="fixed inset-0 z-[70] overflow-hidden transition-opacity duration-500 ease-out"
      style={{ perspective: '2400px', opacity: opening ? 0 : 1, transitionDelay: opening ? `${TURN_MS - 250}ms` : '0ms' }}
      data-testid="planner-cover"
    >
      {/* A capa ocupa a tela inteira e gira pela borda esquerda, como a capa de uma agenda.
          Ao passar de 90° a imagem dá lugar ao verso (papel), sem depender de
          backface-visibility (instável no WebKit). */}
      <div
        className="absolute inset-0 origin-left transition-transform ease-[cubic-bezier(0.6,0.05,0.3,1)]"
        style={{ transform: opening ? 'rotateY(-165deg)' : 'rotateY(0deg)', transitionDuration: `${TURN_MS}ms` }}
      >
        <button
          ref={button}
          type="button"
          onClick={open}
          disabled={opening}
          aria-label={`Abrir o planner (capa ${theme.label})`}
          className="absolute inset-0 block size-full overflow-hidden outline-none"
          style={{ backgroundColor: theme.night }}
        >
          <img src={src} alt="" className="size-full object-cover" draggable={false} />
          {/* Lombada: sombra discreta na borda esquerda. */}
          <span aria-hidden className="absolute inset-y-0 left-0 w-4 bg-gradient-to-r from-black/30 to-transparent" />
          <span
            aria-hidden
            className="absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-black/45 to-transparent pb-[calc(1.75rem+env(safe-area-inset-bottom))] pt-16 text-sm font-medium tracking-wide text-white/90 transition-opacity duration-300"
            style={{ opacity: opening ? 0 : 1 }}
          >
            Toque na capa para abrir
          </span>
        </button>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-surface-secondary"
          style={{ opacity: opening ? 1 : 0, transition: `opacity 0s linear ${EDGE_MS}ms` }}
        />
      </div>
    </div>
  )
}
