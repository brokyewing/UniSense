// IE-046: saf yardımcı — auth.ts'ten buraya taşındı (tek kaynak).
// Sayfa/bileşenlerin firebase'i çekmemesi için auth.ts bu modülü re-export eder.
type AuthSaglayiciUser = { providerData?: Array<{ providerId: string }> | null } | null

export function getAuthProvider(user: AuthSaglayiciUser): string | null {
  if (!user) return null
  const providers = user.providerData?.map((p) => p.providerId) || []
  if (providers.includes('google.com')) return 'google'
  if (providers.includes('password')) return 'email'
  return providers[0] || 'unknown'
}
