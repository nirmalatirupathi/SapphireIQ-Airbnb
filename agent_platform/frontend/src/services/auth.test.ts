import { describe, expect, it } from 'vitest'
import { claimHasRole } from './auth'

describe('OIDC approver role claims', () => {
  it('accepts an exact role in an array claim', () => {
    expect(claimHasRole(['member', 'approver'], 'approver')).toBe(true)
  })

  it('accepts an exact scalar role claim', () => {
    expect(claimHasRole('approver', 'approver')).toBe(true)
  })

  it('does not accept a partial, malformed, or missing role', () => {
    expect(claimHasRole(['member', 'approver-assistant'], 'approver')).toBe(false)
    expect(claimHasRole({ role: 'approver' }, 'approver')).toBe(false)
    expect(claimHasRole(undefined, 'approver')).toBe(false)
  })
})
