export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function messageFrom(data: unknown): string | null {
  if (!data || typeof data !== 'object' || !('detail' in data)) return null
  const { detail } = data
  if (typeof detail === 'string') return detail
  // FastAPI validation errors: [{loc, msg}, …]
  if (!Array.isArray(detail)) return null
  return detail
    .map((d: { loc?: unknown[]; msg?: string }) => {
      const message = (d.msg ?? 'Invalid value').replace(/^Value error, /, '')
      const field = d.loc?.slice(1).at(-1)
      return typeof field === 'string' ? `${field.replaceAll('_', ' ')}: ${message}` : message
    })
    .join('. ')
}

export async function api<T>(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
  body?: unknown,
): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.")
  })
  if (response.status === 204) return undefined as T
  const data: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiError(response.status, messageFrom(data) ?? `Error ${response.status}`)
  }
  return data as T
}
