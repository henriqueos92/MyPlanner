export function ConfigError({ issues }: { issues: string[] }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 p-6">
      <h1 className="text-xl font-semibold">Configuração incompleta</h1>
      <p className="text-sm text-fg-muted">
        Crie o arquivo <code>.env.local</code> a partir de <code>.env.example</code> e reinicie o servidor.
      </p>
      <ul className="list-disc pl-5 text-sm">
        {issues.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </main>
  )
}
