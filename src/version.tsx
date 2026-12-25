// A page that stays open keeps running the version it was loaded with. This offers a reload when a newer one is live.
import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'

const built = (html: string) => /\/assets\/index-[\w-]+\.js/.exec(html)?.[0]
export function useNewVersion() {
  const [stale, setStale] = useState(false)
  useEffect(() => {
    const mine = built(document.documentElement.innerHTML)
    if (!mine) return // The development server has no built files.
    let last = Date.now()
    const check = async () => {
      if (document.hidden || Date.now() - last < 60_000) return
      last = Date.now()
      const live = await fetch('/', { cache: 'no-store' }).then(r => r.text()).then(built, () => undefined)
      if (live) setStale(live !== mine)
    }
    const on = () => void check(), t = setInterval(on, 10 * 60_000)
    document.addEventListener('visibilitychange', on); window.addEventListener('hashchange', on)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', on); window.removeEventListener('hashchange', on) }
  }, [])
  return stale
}
export const NewVersion = () => <div className="new-version" role="status">A new version is ready.<button className="secondary small" onClick={() => location.reload()}><RefreshCw size={14} /> Reload</button></div>
