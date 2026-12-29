// Only Chrome and Edge on a computer have it
declare global {
  interface Window {
    queryLocalFonts?: () => Promise<{ family: string }[]>
  }
}

/** Asks for permission. None where the browser does not tell, or was told no */
export async function installedFonts(): Promise<string[]> {
  if (!window.queryLocalFonts) return []
  try {
    const fonts = await window.queryLocalFonts()
    return [...new Set(fonts.map(({ family }) => family))]
  } catch (e) {
    // The name can still be typed
    console.warn("No list of fonts", e)
    return []
  }
}
