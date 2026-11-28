// PWA install: service worker registration + the browser's install prompt, for the Settings card.
import { useSyncExternalStore } from 'react'

/** Chrome/Edge/Android's install event (not in the DOM typings yet). */
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

let deferred: InstallPrompt | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

export function setupInstall() {
  // Production only: in dev a cached shell would hide code changes.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js'))
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // show our own button instead of the mini-infobar
    deferred = e as InstallPrompt
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    notify()
  })
}

export type InstallState = 'installed' | 'available' | 'ios' | 'unsupported'

function state(): InstallState {
  if (window.matchMedia('(display-mode: standalone)').matches) return 'installed'
  if (deferred) return 'available'
  // iPhone/iPad Safari has no install event; it's Share → Add to Home Screen.
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) return 'ios'
  return 'unsupported'
}

export function useInstall() {
  const current = useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, state)
  async function install() {
    if (!deferred) return
    await deferred.prompt()
    await deferred.userChoice
    deferred = null
    notify()
  }
  return { state: current, install }
}
