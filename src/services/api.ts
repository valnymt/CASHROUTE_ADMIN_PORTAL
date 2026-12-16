import { httpApi } from './httpApi'
import type { Api } from './types'

export * from './types'

/** Portal pages use the authenticated Laravel API. */
export const USE_MOCK_API = false

export const api: Api = httpApi
