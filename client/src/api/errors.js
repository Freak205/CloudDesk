export function getErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (!err) return fallback
  if (!err.response) {
    return 'Cannot reach the server. Check your connection and try again.'
  }
  const data = err.response.data
  if (data && typeof data.message === 'string' && data.message) {
    return data.message
  }
  if (err.response.status === 429) return 'Too many requests. Please wait a moment and try again.'
  return fallback
}

// Returns { [path]: message } from a 400 `details` array
export function getFieldErrors(err) {
  const details = err?.response?.data?.details
  const out = {}
  if (Array.isArray(details)) {
    for (const d of details) {
      if (d?.path && !out[d.path]) out[d.path] = d.message
    }
  }
  return out
}

export const getStatus = (err) => err?.response?.status
