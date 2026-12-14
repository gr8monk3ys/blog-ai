/**
 * The writing sample a visitor pasted into the home page's voice check,
 * carried through sign-up into onboarding so they never paste it twice.
 * sessionStorage: it stays in this tab and is gone when the tab closes.
 */
const KEY = 'blogai:voice-sample'

export function saveVoiceSample(sample: string): void {
  try {
    sessionStorage.setItem(KEY, sample)
  } catch {
    // Storage blocked (private mode, quota): onboarding just starts empty.
  }
}

export function takeVoiceSample(): string | null {
  try {
    const sample = sessionStorage.getItem(KEY)
    sessionStorage.removeItem(KEY)
    return sample
  } catch {
    return null
  }
}
