import { useEffect, useRef, useState } from 'react'

const PORTRAIT_QUERY = '(orientation: portrait) and (max-width: 1024px) and (any-pointer: coarse)'

export function usePortraitNotice() {
  const restoreFocus = useRef<HTMLElement | null>(null)
  const [portrait, setPortrait] = useState(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia(PORTRAIT_QUERY).matches,
  )

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia(PORTRAIT_QUERY)
    const onChange = (): void => {
      if (media.matches && document.activeElement instanceof HTMLElement) {
        restoreFocus.current = document.activeElement
      }
      setPortrait(media.matches)
    }
    onChange()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (!portrait) {
      restoreFocus.current?.focus({ preventScroll: true })
      restoreFocus.current = null
    }
  }, [portrait])
  return portrait
}

export function PortraitNotice() {
  const [manual, setManual] = useState(() => typeof window.screen.orientation?.lock !== 'function')

  const startLandscape = async (): Promise<void> => {
    try {
      if (document.fullscreenEnabled && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen()
      }
      await window.screen.orientation.lock('landscape')
    } catch {
      setManual(true)
    }
  }

  return (
    <div className="anl-portrait-notice" role="alert">
      <div>
        <svg aria-hidden="true" viewBox="0 0 64 64" width="64" height="64" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <rect x="5" y="26" width="54" height="30" rx="5" />
          <path d="M51 38v6M15 17a20 20 0 0 1 35 0m-10 0h10V7" />
        </svg>
        <h1>가로 화면으로 돌려주세요</h1>
        <p>화면이 바뀌지 않으면 기기의 화면 회전 잠금을 해제해 주세요.</p>
        {!manual && <button type="button" className="anl-button anl-button--primary" onClick={startLandscape}>
          가로로 시작
        </button>}
      </div>
    </div>
  )
}
