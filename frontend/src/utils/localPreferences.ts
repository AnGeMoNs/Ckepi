/**
 * Ckepi keeps no cookies and no accounts. The only things it stores live in this browser's
 * localStorage, always under this prefix, and only after the person chooses them (language,
 * theme, reading mode, pinned map cells, closed guide).
 */
const PREFIX = "ckepi-";

/** Saves one preference the person just chose. Storage errors (private mode, quota) are ignored. */
export function savePreference(key: `ckepi-${string}`, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage access errors
  }
}

/** Removes every Ckepi preference from this browser. Returns how many entries were removed. */
export function clearLocalPreferences(): number {
  try {
    const keys = Object.keys(window.localStorage).filter((key) => key.startsWith(PREFIX));
    keys.forEach((key) => window.localStorage.removeItem(key));
    return keys.length;
  } catch {
    return 0;
  }
}
