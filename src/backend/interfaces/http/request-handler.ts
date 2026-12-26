import { searchControl } from "../../../shared/schemas/chat";
import {
  conversations,
  editConversation,
} from "../../application/agent/history";
import { changeSaved } from "../../application/profile/saved";
import { loadState } from "../../application/agent/state";
import { cityWeather } from "../../infrastructure/weather";
import { cities } from "../../../shared/constants/cities";
import { transcribe } from "../../infrastructure/ai/transcribe";
import { orderEvents } from "../events/order-events";
import { readJSON, errorResponse } from "../../errors/error-handler";
import { rateOrder } from "../../application/checkout/checkout-service";
import { demoCheckout, feedback } from "../../../shared/schemas/order";
import { execute } from "../../application/commerce/execute";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  issue,
  identify,
  origin,
  limit,
} from "../../infrastructure/authentication/auth";
import { timedResponse, measure } from "../../infrastructure/database/timing";
import { withClient } from "../../infrastructure/database/transaction";
import { readHome } from "../../application/cart/home";
import { cartSnapshot } from "../../application/cart/cart-session";
import { check, Problem } from "../../domain/problem";
import { profileSchema } from "../../../shared/schemas/profile";
import { pool } from "../../infrastructure/database/connection";
import { hash } from "../../infrastructure/security/digest";
import { account } from "../../application/groups/group-service";
import { tools, type Tool } from "../../../shared/contracts/mcp-tools";
import { chatStream } from "../../application/agent/genie";
const json = (obj: unknown) =>
  NextResponse.json(obj, { headers: { "Cache-Control": "private, no-store" } });
export function handle(req: Request) {
  return timedResponse(() => dispatch(req));
}
async function dispatch(req: Request) {
  try {
    origin(req);
    const url = new URL(req.url),
      path = url.pathname.slice(5),
      [area, id, sub] = path.split("/");
    const get = req.method === "GET",
      post = req.method === "POST";
    if (post && path === "voice") {
      const uid = await measure("auth", () => identify(req));
      await limit(req, "voice" + uid, 10);
      await limit(req, "voice", 30);
      return json(await transcribe(req));
    }
    const body = get
      ? {}
      : z.record(z.string(), z.unknown()).parse(await readJSON(req));
    check(path.split("/").length <= 3, "Unknown operation.", 404);

    const bootstrap = post && path === "bootstrap";
    if (bootstrap) {
      let uid: string | undefined;
      try {
        uid = await measure("auth", () => identify(req));
      } catch (error) {
        if (
          !(error instanceof Problem && error.status === 401) ||
          req.headers.has("authorization")
        )
          throw error;
      }
      if (uid) {
        const initial = await withClient((c) => readHome(c, uid));
        const cart = initial.cart ?? (await execute(uid, "view_cart", {})).cart;
        return json({ user: initial.user, cart });
      }
    }
    if (post && (bootstrap || path === "eval/token" || path === "demo")) {
      await limit(req, bootstrap ? "demo" : path, 100);
      const kind = path === "eval/token" ? "eval" : "demo";
      const profile = profileSchema.parse(body);
      const token = await issue(
        profile,
        kind,
        kind === "demo" ? "Guest" : "Evaluator",
      );
      if (kind === "eval") return json({ token });
      const res = json(
        bootstrap
          ? {
              user: { name: "Guest", profile, email: null, saved: null },
              cart: cartSnapshot([], profile, 0),
            }
          : { ok: true },
      );
      res.cookies.set("twiggy_demo", token, {
        httpOnly: true,
        path: "/",
        maxAge: 86400,
        sameSite: "lax",
        secure: url.protocol === "https:",
      });
      return res;
    }
    if (post && path === "logout") {
      const token = req.headers
        .get("cookie")
        ?.match(/(?:^|; *)twiggy_demo=([^;]+)/)?.[1];
      if (token)
        await pool.query("delete from tokens where hash=$1", [hash(token)]);
      const res = json({ ok: true });
      res.cookies.delete("twiggy_demo");
      return res;
    }
    const uid = await measure("auth", () => identify(req));
    const key = z
      .string()
      .trim()
      .min(1)
      .max(128)
      .optional()
      .parse(req.headers.get("idempotency-key") ?? undefined);
    if (path === "weather" && get) {
      const city = z
        .enum(Object.keys(cities) as [string, ...string[]])
        .parse(url.searchParams.get("city"));
      return json({ weather: await cityWeather(city) });
    }
    if (path === "profile" && get) {
      const {
        rows: [user],
      } = await pool.query(
        `select u.name,case when u.email<>u.id||'@demo.invalid' then u.email end as email,
          p.data-'saved' as profile,p.data->'saved' as saved from profiles p join "user" u on p.uid=u.id where uid=$1`,
        [uid],
      );
      return json(user);
    }
    if (path === "profile/saved" && post)
      return json(await changeSaved(uid, body));
    if (area === "conversations" && id && sub === "memory" && get) {
      const {
        rows: [row],
      } = await pool.query(
        "select c.state,p.data->>'city' as city from conversations c join profiles p on p.uid=c.uid where c.uid=$1 and c.id=$2",
        [uid, z.uuid().parse(id)],
      );
      check(row, "Conversation unavailable.", 404);
      const state = loadState(row.state, row.city, Date.now());
      return json({
        taste: state.taste,
        nicknames: state.learning?.aliases.length ?? 0,
      });
    }
    if (path === "profile" && req.method === "PATCH")
      return json(
        await account(
          uid,
          "profile",
          body,
          url.searchParams.get("include") === "cart",
        ),
      );
    if (area === "groups") {
      check(
        get
          ? !id
          : post &&
              (!id ||
                (!sub && ["leave", "lock"].includes(id)) ||
                sub === "join"),
        "Unknown group operation.",
        404,
      );
      if (get) {
        const {
          rows: [g],
        } = await pool.query(
          "select owner,room,expires,locked from carts where expires>now() and (owner=$1 or owner in (select owner from members where uid=$1))",
          [uid],
        );
        if (!g) return json(null);
        const { rows: members } = await pool.query(
          'select u.id,u.name from "user" u where id=$1 or id in (select uid from members where owner=$1)',
          [g.owner],
        );
        return json({
          members,
          host: g.owner === uid,
          code: g.owner === uid ? g.room : null,
          locked: g.locked,
          expires: g.expires,
        });
      }
      if (post)
        return json(
          await account(
            uid,
            sub === "join"
              ? "join"
              : z.enum(["create", "lock", "leave"]).parse(id || "create"),
            {
              code: sub === "join" ? z.uuid().parse(id) : undefined,
            },
          ),
        );
    }
    if (post && path === "chat") {
      await limit(req, "chat" + uid, 40);
      return chatStream(
        uid,
        z
          .object({
            text: z.string().trim().min(1).max(1500),
            cid: z.string().uuid().optional(),
            requestId: z.uuid().optional(),
            expectedRevision: z.number().int().nonnegative().optional(),
            searchControl: searchControl.optional(),
            fallback: z.boolean().optional(),
            retry: z.boolean().optional(),
            language: z.enum(["en", "hi"]).optional(),
            source: z.enum(["voice", "typed"]).optional(),
            uncertain: z.boolean().optional(),
          })
          .parse(body),
      );
    }
    if (area === "conversations") {
      if (id || !get) z.uuid().parse(id);
      check(!sub, "Unknown conversation operation.", 404);
      if (!id && get)
        return json(await conversations(uid, url.searchParams.get("q") ?? ""));
      if (id && req.method === "PATCH")
        return json(await editConversation(uid, id, body));
      if (req.method === "DELETE") {
        await withClient((c) =>
          c.query("delete from conversations where id=$1 and uid=$2", [
            id,
            uid,
          ]),
        );
        return json({ ok: true });
      }
      if (get)
        return json(
          (
            await pool.query(
              "select m.body - 'metrics' as body from messages m join conversations c on m.cid=c.id where c.id=$1 and uid=$2 order by m.id",
              [id, uid],
            )
          ).rows.map((x) => x.body),
        );
    }
    if (area === "restaurants" && get) {
      if (id && sub === "menu")
        return json(await execute(uid, "get_menu", { restaurant_id: id }));
      check(!id, "Unknown restaurant operation.", 404);
      const params: Record<string, unknown> = {};
      url.searchParams.forEach((v, k) => {
        params[k] = ["veg", "open_only"].includes(k)
          ? v === "true"
          : k === "exclude_allergens"
            ? v.split(",")
            : /^(min_|max_|limit)/.test(k)
              ? Number(v)
              : v;
      });
      return json(await execute(uid, "search_restaurants", params));
    }
    if (area === "cart") {
      if (get && !id) {
        const { cart } = await withClient((c) => readHome(c, uid));
        return json(cart ? { cart } : await execute(uid, "view_cart", {}));
      }
      if (id === "items" && post && !sub)
        return json(await execute(uid, "add_to_cart", body, key));
      if (id === "items" && sub && ["DELETE", "PATCH"].includes(req.method))
        return json(
          await execute(
            uid,
            req.method === "DELETE" ? "remove_from_cart" : "update_cart_item",
            { ...body, dish_id: sub },
            key,
          ),
        );
    }
    if (area === "orders") {
      if (get && !id) return json(await execute(uid, "get_order_history", {}));
      if (get && sub === "stream") {
        return await orderEvents(req, uid, id);
      }
      if (get && !sub)
        return json(await execute(uid, "track_order", { order_id: id }));
      if (post && sub === "feedback")
        return json(
          await rateOrder(
            uid,
            z.string().uuid().parse(id),
            feedback.parse(body),
          ),
        );
      if (post && !sub && (!id || id === "preview")) {
        const { coupon, checkout, ...args } = body;
        check(
          !id || checkout === undefined,
          "Instructions and payment are only accepted when placing an order.",
        );
        return json(
          await execute(
            uid,
            id ? "preview_order" : "place_order",
            args,
            undefined,
            {
              coupon: z.string().max(20).optional().parse(coupon),
              checkout: demoCheckout.optional().parse(checkout),
            },
          ),
        );
      }
      if (post && sub === "cancel")
        return json(await execute(uid, "cancel_order", { order_id: id }));
    }
    if (post && !sub && area === "tool" && Object.hasOwn(tools, id))
      return json(await execute(uid, id as Tool, body, key));
    check(false, "Unknown operation.", 404);
  } catch (e) {
    return errorResponse(e, "api." + req.method);
  }
}
