# @hsrcpay/react

React components and hooks for HSRCPay over [`@hsrcpay/web`](https://github.com/hsrcpay/web-sdk). The card inputs
and the payment flow (prepare, confirm, provider drivers, 3D Secure, continue) run in `https://js.hsrcpay.com/v1/hsrcpay.js`;
this package only wires them into React.

```sh
bun add @hsrcpay/react @hsrcpay/web
```

Peer dependencies: `react` 18 or 19, `@hsrcpay/web`.

## Elements

```tsx
import { loadHsrcpay } from "@hsrcpay/web";
import { CardElement, HsrcpayProvider, useConfirmPayment } from "@hsrcpay/react";

// Outside render, so the script loads once. Resolves null on the server.
const hsrcpayPromise = loadHsrcpay("pk_test_...");

export function Checkout({ paymentId }: { paymentId: string }) {
  return (
    <HsrcpayProvider hsrcpay={hsrcpayPromise} options={{ appearance: { theme: "auto" } }}>
      <PayForm paymentId={paymentId} />
    </HsrcpayProvider>
  );
}

function PayForm({ paymentId }: { paymentId: string }) {
  const { confirmPayment, processing, error } = useConfirmPayment();
  const [complete, setComplete] = useState(false);
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const { payment } = await confirmPayment({ paymentId });
        if (payment) console.log(payment.status); // a hint; the webhook is the final result
      }}
    >
      <CardElement onChange={(e) => setComplete(e.complete)} />
      <button disabled={!complete || processing}>Pay</button>
      {error ? <p role="alert">{error.message}</p> : null}
    </form>
  );
}
```

`useConfirmPayment().confirmPayment({ paymentId })` uses the mounted `<CardElement>`; the card never reaches React
state or your page.

## Merchant form

Your own inputs; the card goes from the page to the hsrcpay API only (never to your server). The page origin MUST be
a card entry origin of the account, else the result has `error.type === "origin_refused"`.

```tsx
const { confirmPayment } = useConfirmPayment();
await confirmPayment({ paymentId, card: { number, expMonth, expYear, cvc, holderName } });
```

## API

- `<HsrcpayProvider hsrcpay options?>`: `hsrcpay` is `loadHsrcpay()`'s promise, an instance, or null. The first
  instance it resolves to is kept; a later different value is ignored. `options` (`ElementsOptions`) is read once.
  A rejected or null load leaves the provider empty.
- `<CardElement options? id? className? style? onReady? onChange? onFocus? onBlur? onLoadError?>`: mounts the card
  iframe into a `<div>`, destroys it on unmount, calls `update()` when `options` change by value. Renders the empty
  `<div>` on the server.
- `useHsrcpay()`: the `Hsrcpay` instance or null (until loaded, and on the server), for `handleNextAction` and
  `retrievePayment`.
- `useElements()`: the provider's `Elements` or null.
- `useConfirmPayment()`: `{ confirmPayment, processing, result, error, reset }`. `confirmPayment` never rejects; it
  resolves with `{ payment }` or `{ error }`. Its own errors: `load_error` / `not_loaded`, `validation_error` /
  `confirm_in_progress`, `element_not_mounted`, `element_and_card`; a throw inside the runtime becomes `api_error` /
  `unexpected_error`.

The hooks throw when used outside `<HsrcpayProvider>`. Content Security Policy and error types: see the
`@hsrcpay/web` README.

## Develop

`@hsrcpay/web` is linked from a sibling clone (`file:../hsrcpay-web-sdk`, run `bun run build` there first) until it
is published.

```sh
bun install
bun test
bun run typecheck
bun run build
```

## Not built

- Not published to npm; the dev dependency on `@hsrcpay/web` points to `../hsrcpay-web-sdk` and MUST become the
  registry version before a release.
- No `usePayment` / `useRetrievePayment` / `useHandleNextAction` hooks; call `useHsrcpay()` and the instance methods.
- Card only: no components for wallets or other payment methods.

## License

Apache-2.0, see `LICENSE` and `NOTICE`.
