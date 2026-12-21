import { useCallback, useEffect, useRef, useState } from 'react'
import { getErrorMessage } from '../api/errors'

/**
 * Runs `fetcher` on mount and whenever `key` changes (key should be a primitive/string).
 * Returns { data, loading, error, status, reload }.
 */
export function useFetch(fetcher, key = '') {
  const fetcherRef = useRef(fetcher)
  useEffect(() => {
    fetcherRef.current = fetcher
  })
  const [state, setState] = useState({ data: null, loading: true, error: null, status: null })
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let active = true
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState((s) => ({ ...s, loading: true, error: null, status: null }))
    fetcherRef
      .current()
      .then((data) => active && setState({ data, loading: false, error: null, status: null }))
      .catch(
        (err) =>
          active &&
          setState((s) => ({
            data: s.data,
            loading: false,
            error: getErrorMessage(err),
            status: err?.response?.status ?? null,
          })),
      )
    return () => {
      active = false
    }
  }, [key, nonce])

  const reload = useCallback(() => setNonce((n) => n + 1), [])
  return { ...state, reload }
}
