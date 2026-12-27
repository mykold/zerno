/**
 * Tells CSS which part of the screen the keyboard leaves. Safari on a phone lays
 * the keyboard over the page, without a change of any height that CSS knows
 */
export function followVisibleArea() {
  const viewport = window.visualViewport
  if (!viewport) return
  const { style } = document.documentElement

  const update = () => {
    // Pinched, it is a part of the page that someone looks at closely
    if (viewport.scale !== 1) return
    const { offsetTop, height } = viewport
    style.setProperty("--visible-middle", `${offsetTop + height / 2}px`)
    style.setProperty("--visible-height", `${height}px`)
  }
  update()
  viewport.addEventListener("resize", update)
  viewport.addEventListener("scroll", update)
}
