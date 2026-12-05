// [b497] O cerere care pica pentru ca reteaua nu e (inca) acolo — tipic in primele secunde dupa revenirea
// telefonului din fundal. Nu e o eroare a motorului: nu aprinde banda „DEGRADED MODE", nu cere refresh.
const _NET_RE = /failed to fetch|networkerror|network error|load failed|err_internet_disconnected|err_network_changed|err_name_not_resolved|err_connection_(reset|refused|closed|aborted)/i
export function isTransientNetworkError(reason: unknown): boolean {
  const s = String(reason || '')
  return s.length > 0 && _NET_RE.test(s)
}
