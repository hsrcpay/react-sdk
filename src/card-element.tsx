import type { CardElement as HsrcpayCardElement, CardElementEvents, CardElementOptions } from "@hsrcpay/web";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useElements, useLoadError } from "./context.js";

export type CardElementProps = {
  options?: CardElementOptions;
  id?: string;
  className?: string;
  style?: CSSProperties;
  onReady?: (element: HsrcpayCardElement) => void;
  onChange?: (event: CardElementEvents["change"]) => void;
  onFocus?: (event: CardElementEvents["focus"]) => void;
  onBlur?: (event: CardElementEvents["blur"]) => void;
  /** The card iframe did not load, or `hsrcpay.js` itself did not (`error.type` is `load_error`). */
  onLoadError?: (event: CardElementEvents["loaderror"]) => void;
};

/**
 * The hsrcpay card inputs (an iframe from js.hsrcpay.com) mounted into a `<div>`. The card never reaches React
 * state or your page. Renders the empty `<div>` on the server and until the provider's instance has loaded.
 */
export function CardElement({ options, id, className, style, ...handlers }: CardElementProps) {
  const elements = useElements();
  const loadError = useLoadError("<CardElement>");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [element, setElement] = useState<HsrcpayCardElement | null>(null);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const optionsKey = JSON.stringify(options ?? {});

  useEffect(() => {
    const container = containerRef.current;
    if (!elements || !container) return;
    const card = elements.getElement("card") ?? elements.create("card", optionsRef.current);
    const onReady = () => handlersRef.current.onReady?.(card);
    const onChange = (event: CardElementEvents["change"]) => handlersRef.current.onChange?.(event);
    const onFocus = (event: CardElementEvents["focus"]) => handlersRef.current.onFocus?.(event);
    const onBlur = (event: CardElementEvents["blur"]) => handlersRef.current.onBlur?.(event);
    const onLoadError = (event: CardElementEvents["loaderror"]) => handlersRef.current.onLoadError?.(event);
    card.on("ready", onReady).on("change", onChange).on("focus", onFocus).on("blur", onBlur).on("loaderror", onLoadError);
    card.mount(container);
    setElement(card);
    return () => {
      card.off("ready", onReady).off("change", onChange).off("focus", onFocus).off("blur", onBlur).off("loaderror", onLoadError);
      card.destroy();
      setElement(null);
    };
  }, [elements]);

  useEffect(() => {
    if (loadError) handlersRef.current.onLoadError?.({ elementType: "card", error: loadError });
  }, [loadError]);

  const appliedKey = useRef(optionsKey);
  useEffect(() => {
    if (!element) {
      appliedKey.current = optionsKey;
      return;
    }
    if (appliedKey.current === optionsKey) return;
    appliedKey.current = optionsKey;
    // Both keys every time: `update()` merges, so an option that was dropped must be named to be reset.
    element.update({ style: optionsRef.current?.style, disabled: optionsRef.current?.disabled });
  }, [element, optionsKey]);

  return <div ref={containerRef} id={id} className={className} style={style} />;
}
