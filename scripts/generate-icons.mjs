// Gera os ícones do app (PWA, iPad/iPhone, favicon) a partir de scripts/icon-source.png
// (arte quadrada 1024×1024, sem transparência, cantos já preenchidos).
import sharp from 'sharp'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const source = join(root, 'scripts/icon-source.png')
const out = (name) => join(root, 'public/icons', name)
const NAVY = '#1B2337'

const rounded = (size, radius) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}" fill="#fff"/></svg>`)

async function square(size, name) {
  await sharp(source).resize(size, size).png().toFile(out(name))
  console.log('✓', name)
}

async function roundedIcon(size, name) {
  const img = await sharp(source).resize(size, size).png().toBuffer()
  await sharp(img).composite([{ input: rounded(size, Math.round(size * 0.22)), blend: 'dest-in' }]).png().toFile(out(name))
  console.log('✓', name)
}

/** Maskable (Android): a arte fica na área segura de 80%, sobre o azul-marinho. */
async function maskable(size, name) {
  const inner = Math.round(size * 0.8)
  const art = await sharp(source).resize(inner, inner).png().toBuffer()
  await sharp({ create: { width: size, height: size, channels: 3, background: NAVY } })
    .composite([{ input: art, left: Math.round((size - inner) / 2), top: Math.round((size - inner) / 2) }])
    .png()
    .toFile(out(name))
  console.log('✓', name)
}

await square(180, 'apple-touch-icon.png') // iPad/iPhone arredondam sozinhos
await roundedIcon(192, 'icon-192.png')
await roundedIcon(512, 'icon-512.png')
await maskable(512, 'icon-maskable-512.png')
await roundedIcon(64, 'favicon.png')
