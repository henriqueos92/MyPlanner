// Gera os ícones PNG do PWA a partir dos SVGs da marca.
import sharp from 'sharp'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const rounded = readFileSync(join(root, 'public/icons/favicon.svg'))
const full = readFileSync(join(root, 'scripts/icon-full.svg'))
const out = (name) => join(root, 'public/icons', name)

const jobs = [
  // Ícones "any": logo com cantos arredondados.
  [rounded, 192, 'icon-192.png'],
  [rounded, 512, 'icon-512.png'],
  // Maskable e Apple: fundo sem transparência, área segura de 70%.
  [full, 512, 'icon-maskable-512.png'],
  [full, 180, 'apple-touch-icon.png'],
]

for (const [svg, size, name] of jobs) {
  let img = sharp(svg, { density: 512 }).resize(size, size)
  if (svg === full) img = img.flatten({ background: '#536B5B' })
  await img.png().toFile(out(name))
  console.log('✓', name)
}
