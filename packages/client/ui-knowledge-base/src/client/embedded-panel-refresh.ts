import { useEffect, useRef, useState } from 'react'

interface RefreshingPanel {
  readonly url: string
}

interface EmbeddedThemeSnapshot<ColorScheme extends string> {
  readonly revision: number
  readonly active: { readonly colorScheme: ColorScheme }
  readonly fontFamilies: { readonly text: string }
  readonly fontSizes: { readonly text: number }
}

/** Shared first-open loading and retry lifecycle for embedded management panels. */
export function useEmbeddedPanelRefresh<Panel extends RefreshingPanel>(
  usePanel: <Result>(select: (value: Panel) => Result) => Result,
  refresh: () => Promise<void>,
) {
  const panel = usePanel(value => value)
  const [revision, setRevision] = useState(0)
  const [preparing, setPreparing] = useState(true)
  const mounted = useRef(false)

  useEffect(() => {
    if (mounted.current) return
    mounted.current = true
    setPreparing(true)
    void refresh().finally(() => { setPreparing(false) })
  }, [refresh])

  const retry = (): void => {
    setRevision(value => value + 1)
    setPreparing(true)
    void refresh().finally(() => { setPreparing(false) })
  }

  return { panel, preparing, retry, revision }
}

/** Read the appearance fields forwarded to an embedded management frame. */
export function useEmbeddedPanelTheme<ColorScheme extends string>(
  useTheme: <Result>(
    select: (snapshot: EmbeddedThemeSnapshot<ColorScheme>) => Result,
  ) => Result,
) {
  return {
    themeRevision: useTheme(snapshot => snapshot.revision),
    colorScheme: useTheme(snapshot => snapshot.active.colorScheme),
    fontFamily: useTheme(snapshot => snapshot.fontFamilies.text),
    fontSize: useTheme(snapshot => snapshot.fontSizes.text),
  }
}
