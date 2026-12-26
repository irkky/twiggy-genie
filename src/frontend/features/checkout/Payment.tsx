import { Bank } from "@phosphor-icons/react/dist/csr/Bank";
import { CreditCard } from "@phosphor-icons/react/dist/csr/CreditCard";
import { Wallet } from "@phosphor-icons/react/dist/csr/Wallet";
import { methodLabels, type DemoCheckout } from "@/shared/schemas/order";

const methods = [
  ["cod", Wallet],
  ["upi", Bank],
  ["card", CreditCard],
] as const;
export function Payment({
  method,
  select,
  disabled,
  decline,
  simulate,
}: {
  method: DemoCheckout["method"];
  select: (method: DemoCheckout["method"]) => void;
  disabled: boolean;
  decline: boolean;
  simulate: (value: boolean) => void;
}) {
  return (
    <fieldset className="demoPayment" disabled={disabled}>
      <legend>
        Payment method <span>Demo</span>
      </legend>
      <div>
        {methods.map(([key, Icon]) => (
          <label key={key}>
            <input
              type="radio"
              name="payment"
              checked={method === key}
              onChange={() => select(key)}
            />
            <Icon />
            {methodLabels[key]}
          </label>
        ))}
      </div>
      <small>Simulated delivery. No payment will be taken.</small>
      {method !== "cod" && (
        <label className="declineToggle">
          <input
            type="checkbox"
            checked={decline}
            onChange={(e) => simulate(e.target.checked)}
          />
          Simulate a failed payment on the next attempt
        </label>
      )}
    </fieldset>
  );
}
