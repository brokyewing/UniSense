import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { User } from 'firebase/auth'

// IE-041: Firebase Auth açılış kritik yolunda değil — `@/services/auth` (ve Firebase)
// ilk render'dan sonra, effect içinde dinamik `import()` ile yüklenir.
let authModulu: Promise<typeof import('@/services/auth')> | null = null

function authYukle(): Promise<typeof import('@/services/auth')> {
  if (!authModulu) {
    authModulu = import('@/services/auth').catch((e) => {
      authModulu = null // başarısız yükleme önbelleğe takılmasın, sonraki denemede tekrar yüklensin
      throw e
    })
  }
  return authModulu
}

async function loginWithGoogle(examTrack?: string): Promise<User> {
  return (await authYukle()).loginWithGoogle(examTrack)
}

async function loginWithEmail(email: string, password: string): Promise<User> {
  return (await authYukle()).loginWithEmail(email, password)
}

async function registerWithEmail(
  email: string,
  password: string,
  displayName?: string,
  examTrack?: string,
): Promise<User> {
  return (await authYukle()).registerWithEmail(email, password, displayName, examTrack)
}

async function logout(): Promise<void> {
  return (await authYukle()).logout()
}

interface AuthContextValue {
  user: User | null
  loading: boolean
  isAuthed: boolean
  loginWithGoogle: (examTrack?: string) => Promise<User>
  loginWithEmail: (email: string, password: string) => Promise<User>
  register: (email: string, password: string, displayName?: string, examTrack?: string) => Promise<User>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let iptal = false
    let unsub: (() => void) | undefined

    authYukle()
      .then((m) => {
        if (iptal) return
        const geriDonus = m.watchAuth((u) => {
          if (iptal) return
          setUser(u)
          setLoading(false)
        })
        if (typeof geriDonus === 'function') {
          unsub = geriDonus
        } else {
          setLoading(false)
        }
      })
      .catch(() => {
        // auth modülü yüklenemezse sonsuz "yükleniyor"ta kalma
        if (!iptal) setLoading(false)
      })

    return () => {
      iptal = true
      unsub?.()
    }
  }, [])

  const value: AuthContextValue = {
    user,
    loading,
    isAuthed: !!user,
    loginWithGoogle,
    loginWithEmail,
    register: registerWithEmail,
    logout,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be inside AuthProvider')
  return ctx
}
