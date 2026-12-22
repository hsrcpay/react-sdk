import { isHsrcpayError, type Elements, type ElementsOptions, type Hsrcpay, type HsrcpayErrorData } from "@hsrcpay/web";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type HsrcpayContextValue = {
  hsrcpay: Hsrcpay | null;
  elements: Elements | null;
  /** Why the `hsrcpay` promise rejected; null while it loads and once it has loaded. */
  loadError: HsrcpayErrorData | null;
};

const EMPTY: HsrcpayContextValue = { hsrcpay: null, elements: null, loadError: null };

const HsrcpayContext = createContext<HsrcpayContextValue | null>(null);

export type HsrcpayProviderProps = {
  /**
   * The result of `loadHsrcpay()` from `@hsrcpay/web`: the instance, its promise, or null (server rendering). The
   * first instance it resolves to is kept; a later different value is ignored. After a failed load, pass the promise
   * of a new `loadHsrcpay()` call to try again.
   */
  hsrcpay: Hsrcpay | Promise<Hsrcpay | null> | null;
  /** Options of the `Elements` group, read once when the instance arrives. */
  options?: ElementsOptions;
  children?: ReactNode;
};

const isPromise = (value: unknown): value is Promise<Hsrcpay | null> =>
  !!value && typeof (value as { then?: unknown }).then === "function";

const loadErrorOf = (thrown: unknown): HsrcpayErrorData =>
  isHsrcpayError(thrown)
    ? thrown
    : { type: "load_error", code: "load_failed", message: thrown instanceof Error ? thrown.message : "hsrcpay.js did not load." };

/** Holds one `Hsrcpay` and its `Elements` for the components and hooks below it. */
export function HsrcpayProvider({ hsrcpay, options, children }: HsrcpayProviderProps) {
  const [value, setValue] = useState<HsrcpayContextValue>(() =>
    hsrcpay && !isPromise(hsrcpay) ? { hsrcpay, elements: hsrcpay.elements(options), loadError: null } : EMPTY,
  );
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const locked = value.hsrcpay !== null;

  useEffect(() => {
    if (locked || !hsrcpay) return;
    let active = true;
    const adopt = (instance: Hsrcpay | null) => {
      if (!active || !instance) return;
      // Outside the updater, which React may run twice.
      const elements = instance.elements(optionsRef.current);
      setValue((current) => (current.hsrcpay ? current : { hsrcpay: instance, elements, loadError: null }));
    };
    if (isPromise(hsrcpay)) {
      setValue((current) => (current.loadError ? EMPTY : current));
      hsrcpay.then(adopt, (thrown: unknown) => {
        if (active) setValue((current) => (current.hsrcpay ? current : { ...EMPTY, loadError: loadErrorOf(thrown) }));
      });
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

/** Internal: why the load failed, for `CardElement` and `useConfirmPayment`. */
export function useLoadError(hook: string): HsrcpayErrorData | null {
  return useHsrcpayContext(hook).loadError;
}

/** The `Hsrcpay` instance, or null until it has loaded (and always on the server). */
export function useHsrcpay(): Hsrcpay | null {
  return useHsrcpayContext("useHsrcpay()").hsrcpay;
}

/** The provider's `Elements`, or null until the instance has loaded. */
export function useElements(): Elements | null {
  return useHsrcpayContext("useElements()").elements;
}
