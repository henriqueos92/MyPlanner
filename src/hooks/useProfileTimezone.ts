import { useEffect, useState } from 'react'
import { deviceTimeZone } from '@/modules/calendar/lib/time'
import { profileService } from '@/services/profile/profileService'
import { useAuthStore } from '@/stores/authStore'

/** Fuso padrão para novos eventos: o do perfil, ou o do dispositivo. */
export function useProfileTimezone(): string {
  const userId = useAuthStore((s) => s.user?.id)
  const [tz, setTz] = useState(deviceTimeZone)
  useEffect(() => {
    if (!userId) return
    profileService
      .get(userId)
      .then((p) => p.timezone && setTz(p.timezone))
      .catch(() => undefined)
  }, [userId])
  return tz
}
