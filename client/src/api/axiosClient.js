import axios from 'axios'

const axiosClient = axios.create({
  baseURL: '/api',
  withCredentials: true,
})

let unauthorizedHandler = null
export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn
}

axiosClient.interceptors.response.use(
  (res) => res,
  (error) => {
    const url = error?.config?.url || ''
    const isAuthCall = url.startsWith('/auth/')
    const status = error?.response?.status
    // A user deactivated mid-session gets 403 "account has been deactivated" on every call: end the session.
    const deactivated = status === 403 && /deactivated/i.test(error?.response?.data?.message || '') && url !== '/auth/login'
    if (((status === 401 && !isAuthCall) || deactivated) && unauthorizedHandler) {
      unauthorizedHandler()
    }
    return Promise.reject(error)
  },
)

export default axiosClient
