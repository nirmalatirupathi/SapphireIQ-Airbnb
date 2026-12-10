import {
  UserManager,
  WebStorageStateStore,
  type User,
  type UserManagerSettings,
} from 'oidc-client-ts'

const authority = import.meta.env.VITE_OIDC_AUTHORITY?.trim() ?? ''
const clientId = import.meta.env.VITE_OIDC_CLIENT_ID?.trim() ?? ''
const hasOidcValues = Boolean(authority || clientId)

export const oidcConfigurationError =
  hasOidcValues && (!authority || !clientId)
    ? 'OIDC authority and client ID must both be configured.'
    : null
export const oidcEnabled = hasOidcValues && oidcConfigurationError === null

const redirectUri =
  import.meta.env.VITE_OIDC_REDIRECT_URI ??
  `${window.location.origin}/auth/callback`
const postLogoutRedirectUri =
  import.meta.env.VITE_OIDC_POST_LOGOUT_REDIRECT_URI ?? window.location.origin
const settings: UserManagerSettings = {
  authority,
  client_id: clientId,
  redirect_uri: redirectUri,
  post_logout_redirect_uri: postLogoutRedirectUri,
  response_type: 'code',
  scope: import.meta.env.VITE_OIDC_SCOPE ?? 'openid profile email',
  userStore: new WebStorageStateStore({ store: window.sessionStorage }),
  stateStore: new WebStorageStateStore({ store: window.sessionStorage }),
}

const userManager =
  oidcEnabled && !oidcConfigurationError ? new UserManager(settings) : null
let initialization: Promise<User | null> | null = null

export function initializeAuthentication(): Promise<User | null> {
  if (!userManager) return Promise.resolve(null)
  initialization ??= (async () => {
    const callback = new URL(redirectUri)
    const current = new URL(window.location.href)
    if (
      current.origin === callback.origin &&
      current.pathname === callback.pathname &&
      (current.searchParams.has('code') ||
        current.searchParams.has('error') ||
        current.searchParams.has('state'))
    ) {
      const user = await userManager.signinRedirectCallback()
      window.history.replaceState({}, document.title, callback.pathname)
      return user
    }
    return userManager.getUser()
  })()
  return initialization
}

export async function beginLogin(): Promise<void> {
  if (oidcConfigurationError) throw new Error(oidcConfigurationError)
  if (!userManager) throw new Error('OIDC sign-in is not configured.')
  await userManager.signinRedirect()
}

export async function beginLogout(): Promise<void> {
  if (!userManager) return
  await userManager.signoutRedirect()
}

export async function getAccessToken(): Promise<string | null> {
  if (!userManager) return null
  const user = await userManager.getUser()
  if (!user || user.expired || !user.access_token) {
    throw new Error('Your sign-in session has expired. Sign in again to continue.')
  }
  return user.access_token
}

export function hasApproverRole(user: User | null): boolean {
  if (!oidcEnabled) return true
  const claimName = import.meta.env.VITE_OIDC_ROLES_CLAIM ?? 'roles'
  const requiredRole = import.meta.env.VITE_OIDC_APPROVER_ROLE ?? 'approver'
  const claim = user?.profile[claimName]
  return claimHasRole(claim, requiredRole)
}

export function claimHasRole(claim: unknown, requiredRole: string): boolean {
  if (typeof claim === 'string') return claim === requiredRole
  return Array.isArray(claim) && claim.some((role) => role === requiredRole)
}

export function getSignedInName(user: User | null): string {
  const name = user?.profile.name
  if (typeof name === 'string' && name.trim()) return name
  const subject = user?.profile.sub
  return typeof subject === 'string' ? subject : 'Signed-in user'
}
