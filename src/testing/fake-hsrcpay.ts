import type {
  CardElement,
  CardElementEventName,
  CardElementEvents,
  CardElementOptions,
  ConfirmPaymentParams,
  ConfirmPaymentResult,
  Elements,
  ElementsOptions,
  Hsrcpay,
} from "@hsrcpay/web";

type AnyHandler = (event: never) => void;

/** An in-memory card element that records calls and lets a test fire events. */
export class FakeCardElement implements CardElement {
  readonly elementType = "card" as const;
  mountedInto: HTMLElement | string | null = null;
  destroyed = false;
  updates: CardElementOptions[] = [];
  private handlers = new Map<CardElementEventName, Set<AnyHandler>>();

  constructor(
    readonly options: CardElementOptions | undefined,
    private readonly onDestroy: () => void,
  ) {}

  mount(target: string | HTMLElement) {
    this.mountedInto = target;
  }
  unmount() {
    this.mountedInto = null;
  }
  destroy() {
    this.destroyed = true;
    this.mountedInto = null;
    this.onDestroy();
  }
  update(options: CardElementOptions) {
    this.updates.push(options);
  }
  focus() {}
  blur() {}
  clear() {}
  on<E extends CardElementEventName>(event: E, handler: (event: CardElementEvents[E]) => void) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(handler as AnyHandler);
    return this;
  }
  off<E extends CardElementEventName>(event: E, handler?: (event: CardElementEvents[E]) => void) {
    if (handler) this.handlers.get(event)?.delete(handler as AnyHandler);
    else this.handlers.delete(event);
    return this;
  }
  emit<E extends CardElementEventName>(event: E, payload: CardElementEvents[E]) {
    for (const handler of [...(this.handlers.get(event) ?? [])]) (handler as (e: CardElementEvents[E]) => void)(payload);
  }
  handlerCount() {
    return [...this.handlers.values()].reduce((sum, set) => sum + set.size, 0);
  }
}

export class FakeElements implements Elements {
  card: FakeCardElement | null = null;
  created = 0;
  constructor(readonly options: ElementsOptions | undefined) {}
  create(_type: "card", options?: CardElementOptions) {
    this.created += 1;
    const card = new FakeCardElement(options, () => {
      if (this.card === card) this.card = null;
    });
    this.card = card;
    return card;
  }
  getElement() {
    return this.card;
  }
}

export class FakeHsrcpay implements Hsrcpay {
  elementsCreated: FakeElements[] = [];
  confirmCalls: ConfirmPaymentParams[] = [];
  confirmImpl: (params: ConfirmPaymentParams) => Promise<ConfirmPaymentResult> = async () => ({
    error: { type: "api_error", code: "not_scripted", message: "not scripted" },
  });

  elements(options?: ElementsOptions) {
    const elements = new FakeElements(options);
    this.elementsCreated.push(elements);
    return elements;
  }
  confirmPayment(params: ConfirmPaymentParams) {
    this.confirmCalls.push(params);
    return this.confirmImpl(params);
  }
  async handleNextAction(): Promise<ConfirmPaymentResult> {
    return { error: { type: "api_error", code: "not_scripted", message: "not scripted" } };
  }
  async retrievePayment() {
    return { error: { type: "api_error" as const, code: "not_scripted", message: "not scripted" } };
  }
}

/** A promise with its resolve function, for scripting async results in order. */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
