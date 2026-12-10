import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from 'react';

/** Page status shown on the right of the top bar. */
export interface TopBarInfo {
  /** "Data as of" date, YYYY-MM-DD. */
  dataAsOf?: string;
  /** Active threshold in percent. */
  thresholdPct?: number;
}

interface TopBarContextValue {
  info: TopBarInfo | null;
  setInfo: (info: TopBarInfo | null) => void;
}

const TopBarContext = createContext<TopBarContextValue>({
  info: null,
  setInfo: () => undefined,
});

/** Lets a page publish its status (data date, threshold) to the shell's top bar. */
export function TopBarProvider({ children }: { children: ReactNode }) {
  const [info, setInfo] = useState<TopBarInfo | null>(null);
  const value = useMemo(() => ({ info, setInfo }), [info]);
  return <TopBarContext.Provider value={value}>{children}</TopBarContext.Provider>;
}

export function useTopBarInfo(): TopBarInfo | null {
  return useContext(TopBarContext).info;
}

/** Shows the given status in the top bar while the calling page is mounted. */
export function usePublishTopBar(dataAsOf: string | undefined, thresholdPct: number | undefined): void {
  const { setInfo } = useContext(TopBarContext);
  useEffect(() => {
    setInfo({ dataAsOf, thresholdPct });
  }, [setInfo, dataAsOf, thresholdPct]);
  useEffect(() => () => setInfo(null), [setInfo]);
}
