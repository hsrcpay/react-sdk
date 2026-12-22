import type { CardElement, CardInput, ConfirmPaymentParams, ConfirmPaymentResult, HsrcpayErrorData } from "@hsrcpay/web";
import { useCallback, useEffect, useRef, useState } from "react";
import { useElements, useHsrcpay, useLoadError } from "./context.js";

/**
 * Elements mode: leave out `element` and `card`; the provider's mounted `<CardElement>` is used. Merchant form mode:
 * pass `card` from your own inputs (sent to the hsrcpay API only).
 */
export type UseConfirmPaymentParams = {
  paymentId: string;
  savePaymentMethod?: boolean;
  element?: CardElement;
  card?: CardInput;
};

export type UseConfirmPayment = {
  confirmPayment(params: UseConfirmPaymentParams): Promise<ConfirmPaymentResult>;
  /** True while a confirm runs; a second call during it resolves with `confirm_in_progress`. */
  processing: boolean;
  /** The last result, or null. */
  result: ConfirmPaymentResult | null;
  /** Shortcut for `result.error`. */
  error: HsrcpayErrorData | null;
  reset(): void;
};

const fail = (code: string, message: string, type: HsrcpayErrorData["type"] = "validation_error"): ConfirmPaymentResult => ({
  error: { type, code, message },
});

/** Wraps `hsrcpay.confirmPayment()` with React state. Never rejects for API or card errors. */
export function useConfirmPayment(): UseConfirmPayment {
  const hsrcpay = useHsrcpay();
  const elements = useElements();
  const loadError = useLoadError("useConfirmPayment()");
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<ConfirmPaymentResult | null>(null);
  const running = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const confirmPayment = useCallback(
    async ({ paymentId, savePaymentMethod, element, card }: UseConfirmPaymentParams): Promise<ConfirmPaymentResult> => {
      if (!hsrcpay && loadError) return { error: loadError };
      if (!hsrcpay) return fail("not_loaded", "hsrcpay.js has not loaded yet.", "load_error");
      if (running.current) return fail("confirm_in_progress", "A confirm is already running for this hook.");
      if (element && card) return fail("element_and_card", "Pass either element or card, not both.");

      let params: ConfirmPaymentParams;
      if (card) {
        params = { paymentId, card };
      } else {
        const target = element ?? elements?.getElement("card") ?? null;
        if (!target) return fail("element_not_mounted", "No <CardElement> is mounted and no card was given.");
        params = { paymentId, element: target };
      }
      if (savePaymentMethod !== undefined) params.savePaymentMethod = savePaymentMethod;

      running.current = true;
      setProcessing(true);
      try {
        const outcome = await hsrcpay.confirmPayment(params);
        if (mounted.current) setResult(outcome);
        return outcome;
      } catch (thrown) {
        const outcome = fail(
          "unexpected_error",
          thrown instanceof Error ? thrown.message : "confirmPayment failed.",
          "api_error",
        );
        if (mounted.current) setResult(outcome);
        return outcome;
      } finally {
        running.current = false;
        if (mounted.current) setProcessing(false);
      }
    },
    [hsrcpay, elements, loadError],
  );

  const reset = useCallback(() => setResult(null), []);

  return { confirmPayment, processing, result, error: result?.error ?? null, reset };
}
