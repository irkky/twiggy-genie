import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Bell } from "@phosphor-icons/react/dist/csr/Bell";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { order } from "@/shared/schemas/order";
import type { Order } from "@/shared/types/order";
import { isActive, statusNames } from "./orderState";
import { trackOrder } from "./LiveOrders";

export const streamLimit = 2;
export function useOrderUpdates(orders: Order[] | undefined) {
  const qc = useQueryClient();
  const ids = orders
    ?.filter(isActive)
    .slice(0, streamLimit)
    .map((o) => o.order_id)
    .join(",");
  useEffect(() => {
    if (!ids || !window.EventSource) return;
    const streams = ids.split(",").map((id) => {
      const stream = new EventSource(
        "/api/orders/" + encodeURIComponent(id) + "/stream",
      );
      stream.onmessage = (e) => {
        let next: Order;
        try {
          next = order.parse(JSON.parse(e.data));
        } catch {
          stream.close();
          void qc.invalidateQueries({ queryKey: ["orders"] });
          return;
        }
        if (next.order_id !== id) return;
        qc.setQueryData<Order[]>(["orders"], (old) =>
          old?.map((o) => (o.order_id === id && isActive(o) ? next : o)),
        );
        if (!isActive(next)) stream.close();
      };
      return stream;
    });
    return () => streams.forEach((stream) => stream.close());
  }, [ids, qc]);

  const previous = useRef<Order[] | undefined>(undefined);
  const audio = useRef<AudioContext | null>(null);
  const [sound, setSound] = useState(false);
  const [browser, setBrowser] = useState(false);
  const [error, warn] = useState("");
  const [alerts, display] = useState<Order[]>([]);
  const timer = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      void audio.current?.close();
    },
    [],
  );
  async function toggleSound() {
    warn("");
    if (sound) {
      void audio.current?.close();
      audio.current = null;
      setSound(false);
      return;
    }
    try {
      const context = (audio.current ??= new AudioContext());
      await context.resume();
      setSound(true);
    } catch {
      warn("Sound isn't available in this browser.");
    }
  }
  async function toggleBrowser() {
    warn("");
    if (browser) {
      setBrowser(false);
      return;
    }
    try {
      if (!("Notification" in window)) throw new Error();
      const permission = await Notification.requestPermission();
      if (permission === "granted") setBrowser(true);
      else warn("Notifications are off. Allow them in your browser settings.");
    } catch {
      warn("Browser notifications aren't available here.");
    }
  }
  const announce = useEffectEvent((changes: Order[]) => {
    display((current) =>
      [
        ...changes,
        ...current.filter(
          (o) => !changes.some((n) => n.order_id === o.order_id),
        ),
      ].slice(0, 3),
    );
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => display([]), 4800);
    const context = audio.current;
    if (sound && context?.state === "running") {
      const tone = context.createOscillator(),
        volume = context.createGain();
      volume.gain.setValueAtTime(0.045, context.currentTime);
      volume.gain.exponentialRampToValueAtTime(
        0.0001,
        context.currentTime + 0.22,
      );
      tone.connect(volume).connect(context.destination);
      tone.start();
      tone.stop(context.currentTime + 0.23);
    }
    if (browser && document.hidden) {
      try {
        for (const o of changes) {
          const alert = new Notification("Twiggy Genie · Demo order", {
            body: statusNames[o.status],
            tag: o.order_id,
            silent: true,
          });
          alert.onclick = () => {
            window.focus();
            if (!document.querySelector('[role="dialog"]'))
              trackOrder(o.order_id);
            alert.close();
          };
        }
      } catch {
        setBrowser(false);
        warn("Browser alerts unavailable. In-app updates are still on.");
      }
    }
  });
  useEffect(() => {
    const before = previous.current;
    previous.current = orders;
    if (!orders || !before) return;
    const changes = orders.filter((o) => {
      const old = before.find((x) => x.order_id === o.order_id);
      return old ? old.status !== o.status : isActive(o);
    });
    if (changes.length) announce(changes);
  }, [orders]);
  const settings = (
    <details className="alertOptions">
      <summary>
        <Bell weight="duotone" /> Order alerts
      </summary>
      <div>
        <small>
          In-app updates are on. These options last until you reload or close
          this tab.
        </small>
        <label>
          <input type="checkbox" checked={sound} onChange={toggleSound} /> Play
          a sound
        </label>
        <label>
          <input type="checkbox" checked={browser} onChange={toggleBrowser} />{" "}
          Browser alerts while away
        </label>
        {error && <small role="status">{error}</small>}
      </div>
    </details>
  );
  const notifications = (
    <div className="orderAlerts" aria-live="polite">
      {alerts.map((o) => (
        <div key={o.order_id}>
          <button
            onClick={() => {
              display([]);
              trackOrder(o.order_id);
            }}
          >
            <Bell weight="fill" /> #{o.order_id.slice(0, 8)} ·{" "}
            {statusNames[o.status]}
          </button>
          <button
            aria-label="Dismiss update"
            onClick={() =>
              display((current) =>
                current.filter((x) => x.order_id !== o.order_id),
              )
            }
          >
            <X />
          </button>
        </div>
      ))}
    </div>
  );
  return { settings, notifications };
}
