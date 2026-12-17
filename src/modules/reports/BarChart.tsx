import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'

export interface BarDatum {
  key: string
  label: string
  title: string
  value: number
}

interface Props {
  data: BarDatum[]
  /** Nome da medida (ex.: "Tarefas concluídas"), usado no rótulo e na tabela. */
  measure: string
  format?: (v: number) => string
  height?: number
}

/** Teto "redondo" para o eixo: 1, 2, 5 × 10^n. */
function niceMax(v: number): number {
  if (v <= 0) return 1
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  return [1, 2, 5, 10].map((m) => m * p).find((m) => m >= v)!
}

/**
 * Barras de uma única série (cor principal). Dica ao passar o dedo/mouse ou focar
 * pelo teclado, e alternância para uma tabela com os mesmos números.
 */
export function BarChart({ data, measure, format = String, height = 180 }: Props) {
  const [active, setActive] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const id = useId()
  const max = niceMax(Math.max(...data.map((d) => d.value), 0))
  const total = data.reduce((s, d) => s + d.value, 0)
  const W = 100 // largura em unidades relativas (viewBox), barras em %
  const slot = W / data.length
  const gap = Math.min(slot * 0.25, 1.2)
  const labelEvery = data.length > 16 ? Math.ceil(data.length / 8) : 1
  const hovered = active !== null ? data[active] : null

  return (
    <figure className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <figcaption className="text-sm text-fg-muted">
          {measure} · total {format(total)}
        </figcaption>
        <Button variant="link" size="sm" aria-expanded={table} aria-controls={`${id}-table`} onClick={() => setTable((t) => !t)}>
          {table ? 'Ver gráfico' : 'Ver tabela'}
        </Button>
      </div>

      {table ? (
        <div id={`${id}-table`} tabIndex={0} role="region" aria-label={`Tabela: ${measure}`} className="max-h-72 overflow-auto rounded-md border border-border focus-visible:outline-2 focus-visible:outline-ring">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface-secondary text-left">
              <tr>
                <th className="px-3 py-2 font-medium">Período</th>
                <th className="px-3 py-2 text-right font-medium">{measure}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.key} className="border-t border-border">
                  <td className="px-3 py-1.5">{d.title}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{format(d.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative" style={{ height: height + 22 }} onPointerLeave={() => setActive(null)}>
          {/* Grade recessiva: 0, metade e teto */}
          {[0, 0.5, 1].map((f) => (
            <div key={f} className="pointer-events-none absolute inset-x-0 flex items-center gap-2" style={{ top: height * (1 - f) - 1 }}>
              <div className="h-px flex-1 bg-border" />
              <span className="w-10 text-right text-[11px] tabular-nums text-fg-muted">{format(max * f)}</span>
            </div>
          ))}
          <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="absolute left-0 top-0 overflow-visible" style={{ width: 'calc(100% - 3rem)', height }} role="img" aria-label={`${measure}: ${data.map((d) => `${d.title}, ${format(d.value)}`).join('; ')}`}>
            {data.map((d, i) => {
              const h = (d.value / max) * height
              const x = i * slot + gap / 2
              const w = slot - gap
              return (
                <g key={d.key}>
                  {d.value > 0 && (
                    <path
                      d={`M${x},${height} V${height - h + Math.min(4, h)} Q${x},${height - h} ${x + Math.min(w / 2, 1)},${height - h} H${x + w - Math.min(w / 2, 1)} Q${x + w},${height - h} ${x + w},${height - h + Math.min(4, h)} V${height} Z`}
                      fill="var(--primary)"
                      opacity={active === null || active === i ? 1 : 0.45}
                    />
                  )}
                </g>
              )
            })}
          </svg>
          {/* Alvos de toque maiores que a barra (coluna inteira), focáveis pelo teclado */}
          <div className="absolute left-0 top-0 flex" style={{ width: 'calc(100% - 3rem)', height: height + 22 }}>
            {data.map((d, i) => (
              <button
                key={d.key}
                type="button"
                className="relative flex-1 rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
                aria-label={`${d.title}: ${format(d.value)}`}
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              >
              </button>
            ))}
          </div>
          {/* Rótulos do eixo fora dos botões: o nome acessível da barra já traz a data completa */}
          <div className="pointer-events-none absolute bottom-0 left-0 flex" style={{ width: 'calc(100% - 3rem)' }} aria-hidden>
            {data.map((d, i) => (
              <span key={d.key} className="flex-1 truncate text-center text-[11px] text-fg-muted">
                {i % labelEvery === 0 ? d.label : ''}
              </span>
            ))}
          </div>
          {hovered && (
            <div
              role="status"
              className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs shadow-pop"
              style={{ left: `calc((100% - 3rem) * ${(active! + 0.5) / data.length})`, top: 0 }}
            >
              <span className="font-medium text-fg">{hovered.title}</span>
              <span className="ml-2 tabular-nums text-fg">{format(hovered.value)}</span>
            </div>
          )}
        </div>
      )}
    </figure>
  )
}

/** Lista com barras horizontais para composição (categoria, projeto…). */
export function Breakdown({ rows, format = String, label }: { rows: { key: string; name: string; color?: string; value: number }[]; format?: (v: number) => string; label: string }) {
  const max = Math.max(...rows.map((r) => r.value), 0) || 1
  if (rows.length === 0) return <p className="text-sm text-fg-muted">Sem dados no período.</p>
  return (
    <ul aria-label={label} className="flex flex-col gap-2.5">
      {rows.map((r) => (
        <li key={r.key} className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              {r.color && <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: r.color }} aria-hidden />}
              <span className="truncate">{r.name}</span>
            </span>
            <span className="tabular-nums text-fg-muted">{format(r.value)}</span>
          </div>
          <div className="h-1.5 rounded-full bg-surface-secondary" aria-hidden>
            <div className="h-full rounded-full bg-primary" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}
