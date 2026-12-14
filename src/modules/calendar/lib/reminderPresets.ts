export const REMINDER_PRESETS = [
  { minutes: 0, label: 'No horário' },
  { minutes: 5, label: '5 min antes' },
  { minutes: 10, label: '10 min antes' },
  { minutes: 15, label: '15 min antes' },
  { minutes: 30, label: '30 min antes' },
  { minutes: 60, label: '1 hora antes' },
  { minutes: 120, label: '2 horas antes' },
  { minutes: 1440, label: '1 dia antes' },
  { minutes: 2880, label: '2 dias antes' },
  { minutes: 10080, label: '1 semana antes' },
] as const

export function reminderLabel(minutes: number): string {
  return REMINDER_PRESETS.find((p) => p.minutes === minutes)?.label ?? `${minutes} min antes`
}
