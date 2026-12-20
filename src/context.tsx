import type { Elements, ElementsOptions, Hsrcpay } from "@hsrcpay/web";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type HsrcpayContextValue = { hsrcpay: Hsrcpay | null; elements: Elements | null };

const HsrcpayContext = createContext<HsrcpayContextValue | null>(null);

export type HsrcpayProviderProps = {
  /**
   * The result of `loadHsrcpay()` from `@hsrcpay/web`: the instance, its promise, or null (server rendering). The
   * first instance it resolves to is kept; a later different value is ignored.
   */
  hsrcpay: Hsrcpay | Promise<Hsrcpay | null> | null;
  /** Options of the `Elements` group, read once when the instance arrives. */
  options?: ElementsOptions;
  children?: ReactNode;
};

const isPromise = (value: unknown): value is Promise<Hsrcpay | null> =>
  !!value && typeof (value as { then?: unknown }).then === "function";

/** Holds one `Hsrcpay` and its `Elements` for the components and hooks below it. */
export function HsrcpayProvider({ hsrcpay, options, children }: HsrcpayProviderProps) {
  const [value, setValue] = useState<HsrcpayContextValue>(() =>
    hsrcpay && !isPromise(hsrcpay) ? { hsrcpay, elements: hsrcpay.elements(options) } : { hsrcpay: null, elements: null },
  );
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const locked = value.hsrcpay !== null;

  useEffect(() => {
    if (locked || !hsrcpay) return;
    let active = true;
    const adopt = (instance: Hsrcpay | null) => {
      if (!active || !instance) return;
      setValue((current) =>
        current.hsrcpay ? current : { hsrcpay: instance, elements: instance.elements(optionsRef.current) },
      );
    };
    if (isPromise(hsrcpay)) {
      // A failed load leaves the provider empty; the caller sees the rejection on its own promise.
      hsrcpay.then(adopt, () => undefined);
    } else {
      adopt(hsrcpay);
    }
    return () => {
      active = false;
    };
  }, [hsrcpay, locked]);

  return <HsrcpayContext.Provider value={value}>{children}</HsrcpayContext.Provider>;
}

function useHsrcpayContext(hook: string): HsrcpayContextValue {
  const value = useContext(HsrcpayContext);
  if (!value) throw new Error(`${hook} must be used inside <HsrcpayProvider>.`);
  return value;
}

/** The `Hsrcpay` instance, or null until it has loaded (and always on the server). */
export function useHsrcpay(): Hsrcpay | null {
  return useHsrcpayContext("useHsrcpay()").hsrcpay;
}

/** The provider's `Elements`, or null until the instance has loaded. */
export function useElements(): Elements | null {
  return useHsrcpayContext("useElements()").elements;
}
