// Criptografia de tokens (AES-256-GCM) e utilitários OAuth/PKCE.
// Usa apenas WebCrypto: funciona no Deno (Edge Functions) e no Node (testes).

const enc = new TextEncoder()
const dec = new TextDecoder()

export function toBase64Url(bytes: Uint8Array): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const b64 = value.replaceAll('-', '+').replaceAll('_', '/') + '==='.slice((value.length + 3) % 4)
  const bin = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** Gera um token aleatório criptograficamente seguro (base64url). */
export function randomToken(bytes = 32): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)))
}

/** PKCE: code_challenge = BASE64URL(SHA256(code_verifier)). */
export async function pkceChallenge(verifier: string): Promise<string> {
  return toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(verifier))))
}

/** Importa a chave a partir de 32 bytes em base64 (secret TOKEN_ENCRYPTION_KEY). */
export async function importTokenKey(base64Key: string): Promise<CryptoKey> {
  const raw = fromBase64Url(base64Key.trim())
  if (raw.length !== 32) throw new Error('TOKEN_ENCRYPTION_KEY deve ter 32 bytes em base64')
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

/** Formato: v1.<iv>.<ciphertext+tag> (base64url). O id da conta entra como dado associado. */
export async function encryptSecret(key: CryptoKey, plaintext: string, associatedData: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(associatedData) }, key, enc.encode(plaintext)),
  )
  return `v1.${toBase64Url(iv)}.${toBase64Url(ct)}`
}

export async function decryptSecret(key: CryptoKey, payload: string, associatedData: string): Promise<string> {
  const [version, iv, ct] = payload.split('.')
  if (version !== 'v1' || !iv || !ct) throw new Error('Formato de segredo inválido')
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64Url(iv), additionalData: enc.encode(associatedData) },
    key,
    fromBase64Url(ct),
  )
  return dec.decode(plain)
}

/** Comparação em tempo constante (clientState de webhooks). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
