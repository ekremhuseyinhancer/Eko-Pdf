import { invoke } from '@tauri-apps/api/core'
import { check, type Update } from '@tauri-apps/plugin-updater'
import { relaunch } from '@tauri-apps/plugin-process'

export const RELEASE_NOTES_URL = 'https://ekremhuseyinhancer.github.io/Eko-Pdf/release-notes.json'
export const RELEASE_NOTES_PAGE = 'https://ekremhuseyinhancer.github.io/Eko-Pdf/yama-notlari.html'

export type ReleaseNote = { version: string; date: string; title: string; sections: { title: string; items: string[] }[] }

/** Compares dotted versions such as 0.1.10 and 0.1.9 numerically. */
export function compareVersions(a: string, b: string) {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d
  }
  return 0
}

/** Notes for every version after `current` up to and including `target`, newest first. */
export function notesBetween(notes: ReleaseNote[], current: string, target: string) {
  return notes
    .filter(n => compareVersions(n.version, current) > 0 && compareVersions(n.version, target) <= 0)
    .sort((a, b) => compareVersions(b.version, a.version))
}

/**
 * Looks for a newer release. Returns null for Store installs (the Store updates them),
 * when offline, or when the app is up to date. Never downloads anything by itself.
 */
export async function findUpdate(): Promise<Update | null> {
  try {
    if (!await invoke<boolean>('can_self_update')) return null
    return await check({ timeout: 15000 })
  } catch {
    return null
  }
}

export async function fetchReleaseNotes(): Promise<ReleaseNote[]> {
  try {
    const response = await fetch(RELEASE_NOTES_URL, { cache: 'no-store' })
    if (!response.ok) return []
    const data = await response.json()
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}

/** Downloads and installs the update the user accepted, reporting progress from 0 to 1. */
export async function installUpdate(update: Update, progress: (fraction: number | null) => void) {
  let total = 0, received = 0
  await update.downloadAndInstall(event => {
    if (event.event === 'Started') { total = event.data.contentLength || 0; progress(total ? 0 : null) }
    else if (event.event === 'Progress') { received += event.data.chunkLength; progress(total ? Math.min(received / total, 1) : null) }
    else progress(1)
  })
  // Windows closes the app while the installer runs; elsewhere start the new version.
  await relaunch()
}
