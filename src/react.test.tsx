import { afterEach, describe, expect, test } from "bun:test";
import type { ConfirmPaymentResult, Hsrcpay, PublicPayment } from "@hsrcpay/web";
import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { CardElement } from "./card-element";
import { HsrcpayProvider, useElements, useHsrcpay } from "./context";
import { deferred, FakeHsrcpay } from "./testing/fake-hsrcpay";
import { useConfirmPayment, type UseConfirmPayment } from "./use-confirm-payment";

let root: Root | null = null;
let container: HTMLElement | null = null;

async function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root!.render(node));
}

async function rerender(node: ReactNode) {
  await act(async () => root!.render(node));
}

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  container?.remove();
  root = null;
  container = null;
});

const payment = { id: "pay_1", status: "succeeded" } as unknown as PublicPayment;

describe("HsrcpayProvider", () => {
  test("gives the instance and its elements to hooks", async () => {
    const hsrcpay = new FakeHsrcpay();
    const seen: { hsrcpay: Hsrcpay | null; hasElements: boolean }[] = [];
    function Probe() {
      seen.push({ hsrcpay: useHsrcpay(), hasElements: useElements() !== null });
      return null;
    }
    await render(
      <HsrcpayProvider hsrcpay={hsrcpay} options={{ appearance: { theme: "dark" } }}>
        <Probe />
      </HsrcpayProvider>,
    );
    expect(seen.at(-1)).toEqual({ hsrcpay, hasElements: true });
    expect(hsrcpay.elementsCreated).toHaveLength(1);
    expect(hsrcpay.elementsCreated[0]!.options).toEqual({ appearance: { theme: "dark" } });
  });

  test("waits for a promise and keeps the first instance", async () => {
    const first = new FakeHsrcpay();
    const second = new FakeHsrcpay();
    const load = deferred<Hsrcpay | null>();
    let current = null as Hsrcpay | null;
    function Probe() {
      current = useHsrcpay();
      return null;
    }
    await render(
      <HsrcpayProvider hsrcpay={load.promise}>
        <Probe />
      </HsrcpayProvider>,
    );
    expect(current).toBeNull();
    await act(async () => load.resolve(first));
    expect(current).toBe(first);

    await rerender(
      <HsrcpayProvider hsrcpay={second}>
        <Probe />
      </HsrcpayProvider>,
    );
    expect(current).toBe(first);
    expect(second.elementsCreated).toHaveLength(0);
  });

  test("stays empty when the load resolves null or rejects", async () => {
    let current = null as Hsrcpay | null;
    function Probe() {
      current = useHsrcpay();
      return null;
    }
    const failed = Promise.reject(new Error("load failed"));
    failed.catch(() => undefined);
    await render(
      <HsrcpayProvider hsrcpay={failed}>
        <Probe />
      </HsrcpayProvider>,
    );
    expect(current).toBeNull();
    await rerender(
      <HsrcpayProvider hsrcpay={Promise.resolve(null)}>
        <Probe />
      </HsrcpayProvider>,
    );
    expect(current).toBeNull();
  });

  test("a failed load reaches onLoadError and confirmPayment, and a new promise recovers", async () => {
    const failure = { type: "load_error" as const, code: "script_failed", message: "Could not load." };
    const failed = Promise.reject(failure);
    failed.catch(() => undefined);
    const events: unknown[] = [];
    const hook: { current: UseConfirmPayment | null } = { current: null };
    function Probe() {
      hook.current = useConfirmPayment();
      return <CardElement onLoadError={(event) => events.push(event)} />;
    }
    const app = (promise: Promise<Hsrcpay | null>) => (
      <HsrcpayProvider hsrcpay={promise}>
        <Probe />
      </HsrcpayProvider>
    );
    await render(app(failed));
    expect(events).toEqual([{ elementType: "card", error: failure }]);
    expect(await hook.current!.confirmPayment({ paymentId: "p" })).toEqual({ error: failure });

    const hsrcpay = new FakeHsrcpay();
    await rerender(app(Promise.resolve(hsrcpay)));
    expect(hsrcpay.elementsCreated[0]!.card!.mountedInto).not.toBeNull();
    expect(events).toHaveLength(1);
  });

  test("hooks throw outside the provider", async () => {
    function Probe() {
      useHsrcpay();
      return null;
    }
    const errors: unknown[] = [];
    const original = console.error;
    console.error = () => undefined;
    try {
      await render(<Probe />).catch((error: unknown) => errors.push(error));
    } finally {
      console.error = original;
    }
    expect(String(errors[0])).toContain("inside <HsrcpayProvider>");
  });

  test("renders on the server with no instance", () => {
    const html = renderToString(
      <HsrcpayProvider hsrcpay={null}>
        <CardElement id="card" />
      </HsrcpayProvider>,
    );
    expect(html).toBe('<div id="card"></div>');
  });
});

describe("CardElement", () => {
  test("creates, mounts and forwards events, and destroys on unmount", async () => {
    const hsrcpay = new FakeHsrcpay();
    const changes: unknown[] = [];
    const ready: unknown[] = [];
    await render(
      <HsrcpayProvider hsrcpay={hsrcpay}>
        <CardElement id="card" options={{ disabled: false }} onChange={(e) => changes.push(e)} onReady={(el) => ready.push(el)} />
      </HsrcpayProvider>,
    );
    const elements = hsrcpay.elementsCreated[0]!;
    const card = elements.card!;
    expect(card.options).toEqual({ disabled: false });
    expect(card.mountedInto).toBe(container!.querySelector("#card") as HTMLElement);

    const change = { elementType: "card" as const, empty: false, complete: true, brand: "visa" as const, error: null };
    await act(async () => card.emit("change", change));
    await act(async () => card.emit("ready", { elementType: "card" }));
    expect(changes).toEqual([change]);
    expect(ready).toEqual([card]);

    await act(async () => root!.unmount());
    root = null;
    expect(card.destroyed).toBe(true);
    expect(card.handlerCount()).toBe(0);
  });

  test("updates the element when options change, not on every render", async () => {
    const hsrcpay = new FakeHsrcpay();
    await render(
      <HsrcpayProvider hsrcpay={hsrcpay}>
        <CardElement options={{ disabled: false }} />
      </HsrcpayProvider>,
    );
    const card = hsrcpay.elementsCreated[0]!.card!;
    await rerender(
      <HsrcpayProvider hsrcpay={hsrcpay}>
        <CardElement options={{ disabled: false }} />
      </HsrcpayProvider>,
    );
    expect(card.updates).toEqual([]);
    await rerender(
      <HsrcpayProvider hsrcpay={hsrcpay}>
        <CardElement options={{ disabled: true }} />
      </HsrcpayProvider>,
    );
    expect(card.updates).toEqual([{ disabled: true }]);

    await rerender(
      <HsrcpayProvider hsrcpay={hsrcpay}>
        <CardElement />
      </HsrcpayProvider>,
    );
    // `update()` merges in the runtime: a dropped option is named, so it goes back to its default.
    expect(Object.keys(card.updates.at(-1)!).sort()).toEqual(["disabled", "style"]);
    expect(card.updates.at(-1)!.disabled).toBeUndefined();
  });

  test("survives StrictMode double effects with one live element", async () => {
    const hsrcpay = new FakeHsrcpay();
    await render(
      <StrictMode>
        <HsrcpayProvider hsrcpay={hsrcpay}>
          <CardElement />
        </HsrcpayProvider>
      </StrictMode>,
    );
    // StrictMode may build a throwaway Elements in the state initializer; only one holds a card.
    const used = hsrcpay.elementsCreated.filter((candidate) => candidate.created > 0);
    expect(used).toHaveLength(1);
    const elements = used[0]!;
    expect(elements.card).not.toBeNull();
    expect(elements.card!.destroyed).toBe(false);
    expect(elements.card!.mountedInto).not.toBeNull();
  });
});

describe("useConfirmPayment", () => {
  async function renderHook(hsrcpay: FakeHsrcpay | null, withCard: boolean) {
    const ref: { current: UseConfirmPayment | null } = { current: null };
    function Probe() {
      ref.current = useConfirmPayment();
      return null;
    }
    await render(
      <HsrcpayProvider hsrcpay={hsrcpay}>
        {withCard ? <CardElement /> : null}
        <Probe />
      </HsrcpayProvider>,
    );
    return ref;
  }

  test("confirms with the mounted card element and tracks processing", async () => {
    const hsrcpay = new FakeHsrcpay();
    const pending = deferred<ConfirmPaymentResult>();
    hsrcpay.confirmImpl = () => pending.promise;
    const hook = await renderHook(hsrcpay, true);

    let outcome: Promise<ConfirmPaymentResult> | null = null;
    await act(async () => {
      outcome = hook.current!.confirmPayment({ paymentId: "pay_1", savePaymentMethod: true });
    });
    expect(hook.current!.processing).toBe(true);
    expect(hsrcpay.confirmCalls).toEqual([
      { paymentId: "pay_1", element: hsrcpay.elementsCreated[0]!.card!, savePaymentMethod: true },
    ]);

    const second = await hook.current!.confirmPayment({ paymentId: "pay_1" });
    expect(second.error?.code).toBe("confirm_in_progress");

    await act(async () => pending.resolve({ payment }));
    expect(await outcome!).toEqual({ payment });
    expect(hook.current!.processing).toBe(false);
    expect(hook.current!.result).toEqual({ payment });
    expect(hook.current!.error).toBeNull();
  });

  test("merchant form mode passes the card and keeps the error", async () => {
    const hsrcpay = new FakeHsrcpay();
    const refused = { type: "origin_refused" as const, code: "card_entry_origin_refused", message: "m", status: 403 };
    hsrcpay.confirmImpl = async () => ({ error: refused });
    const hook = await renderHook(hsrcpay, false);
    const card = { number: "4242424242424242", expMonth: 12, expYear: 2030, cvc: "123" };

    await act(async () => {
      await hook.current!.confirmPayment({ paymentId: "pay_2", card });
    });
    expect(hsrcpay.confirmCalls).toEqual([{ paymentId: "pay_2", card }]);
    expect(hook.current!.error).toEqual(refused);

    await act(async () => hook.current!.reset());
    expect(hook.current!.result).toBeNull();
  });

  test("refuses without an instance, without a card and with both", async () => {
    expect((await (await renderHook(null, false)).current!.confirmPayment({ paymentId: "p" })).error?.code).toBe("not_loaded");
    await act(async () => root!.unmount());
    root = null;

    const hsrcpay = new FakeHsrcpay();
    const hook = await renderHook(hsrcpay, false);
    expect((await hook.current!.confirmPayment({ paymentId: "p" })).error?.code).toBe("element_not_mounted");
    const element = hsrcpay.elementsCreated[0]!.create("card");
    const card = { number: "4242424242424242", expMonth: 1, expYear: 2031, cvc: "1" };
    expect((await hook.current!.confirmPayment({ paymentId: "p", element, card })).error?.code).toBe("element_and_card");
    expect(hsrcpay.confirmCalls).toHaveLength(0);
  });

  test("turns a thrown runtime error into an error result", async () => {
    const hsrcpay = new FakeHsrcpay();
    hsrcpay.confirmImpl = async () => {
      throw new Error("boom");
    };
    const hook = await renderHook(hsrcpay, true);
    let outcome: ConfirmPaymentResult | null = null;
    await act(async () => {
      outcome = await hook.current!.confirmPayment({ paymentId: "p" });
    });
    expect(outcome!.error).toEqual({ type: "api_error", code: "unexpected_error", message: "boom" });
    expect(hook.current!.processing).toBe(false);
  });
});
