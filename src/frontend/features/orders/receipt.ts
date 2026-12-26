import {
  PDFDocument,
  StandardFonts,
  rgb,
  PageSizes,
  type PDFPage,
} from "pdf-lib";
import { methodLabels } from "@/shared/schemas/order";
import type { Order } from "@/shared/types/order";
import { statusNames } from "./orderState";

const green = rgb(0.1, 0.29, 0.21),
  muted = rgb(0.31, 0.39, 0.32),
  cream = rgb(0.98, 0.96, 0.91);
const money = (value: number) => "INR " + value.toLocaleString("en-IN");

export async function downloadReceipt(o: Order) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const { summary, checkout } = o;
  pdf.setTitle("Twiggy Genie receipt " + o.order_id);
  let page: PDFPage,
    y = 0;
  const edge = 551;
  function text(
    label: string,
    x: number,
    baseline: number,
    size = 11,
    heavy = false,
    end = false,
  ) {
    const font = heavy ? bold : regular;
    const width = font.widthOfTextAtSize(label, size);
    page.drawText(label, {
      x: end ? x - width : x,
      y: baseline,
      size,
      font,
      color: heavy ? green : muted,
    });
  }
  function newPage() {
    page = pdf.addPage(PageSizes.A4);
    page.drawRectangle({ x: 0, y: 727, width: 596, height: 116, color: cream });
    text("Twiggy Genie", 44, 787, 23, true);
    text("DEMO RECEIPT", edge, 791, 11, true, true);
    text("Order #" + o.order_id, 44, 755, 10);
    text(statusNames[o.status], edge, 755, 11, true, true);
    text("Simulated order only. No real charge or tax invoice.", 44, 38, 10);
    text("Page " + pdf.getPageCount(), edge, 38, 10, false, true);
    y = 694;
  }
  function space(height: number) {
    if (y - height < 60) newPage();
  }
  function rule() {
    page.drawLine({
      start: { x: 44, y },
      end: { x: edge, y },
      thickness: 1,
      color: rgb(0.83, 0.86, 0.81),
    });
    y -= 23;
  }
  const canvas = document.createElement("canvas");
  canvas.width = 1500;
  canvas.height = 72;
  const ctx = canvas.getContext("2d")!;
  // Keep prices and ordinary text selectable. Let the browser shape complex
  // scripts (including Devanagari conjuncts) that Helvetica can't represent.
  async function row(label: string, value = "", heavy = false) {
    const clean = label.replace(/\s+/g, " ").trim();
    const unicode = /[^ -~]/.test(clean);
    const size = heavy ? 12 : 11;
    if (unicode) {
      await document.fonts.load('36px "Noto Sans Devanagari"', clean);
      ctx.font =
        (heavy ? "bold " : "") +
        size * 3 +
        'px "DM Sans Variable","Noto Sans Devanagari",sans-serif';
      ctx.fillStyle = heavy ? "#1d4a35" : "#50634f";
    }
    const measure = (s: string) =>
      unicode
        ? ctx.measureText(s).width / 3
        : (heavy ? bold : regular).widthOfTextAtSize(s, size);
    const limit = value ? 365 : 495;
    const lines: string[] = [];
    let line = "";
    for (const part of clean.split(/( )/)) {
      if (measure(line + part) > limit && line) {
        lines.push(line.trim());
        line = "";
      }
      if (measure(part) > limit) {
        for (const { segment } of new Intl.Segmenter().segment(part)) {
          if (measure(line + segment) > limit) {
            lines.push(line);
            line = "";
          }
          line += segment;
        }
      } else line += part;
    }
    lines.push(line.trim());
    space(lines.length * 20 + 6);
    if (value) text(value, edge, y, size, heavy, true);
    for (const part of lines) {
      space(20);
      if (unicode) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.fillText(part, 0, 49);
        const image = await pdf.embedPng(canvas.toDataURL());
        page.drawImage(image, { x: 44, y: y - 7.7, width: 500, height: 24 });
      } else text(part, 44, y, size, heavy);
      y -= 20;
    }
    y -= 6;
  }

  newPage();
  await row(summary.items[0]?.restaurant ?? "Order", "", true);
  await row(
    "Placed " + new Date(o.created).toLocaleString("en-IN"),
    "Menu ETA " + summary.eta + " min",
  );
  await row("Deliver to " + summary.address);
  rule();
  await row("Item / unit price", "Amount", true);
  for (const d of summary.items) {
    const member = summary.group ? " (" + d.by + ")" : "";
    await row(
      d.quantity + " x " + d.name + member + " at " + money(d.price),
      money(d.price * d.quantity),
    );
  }
  space(summary.offer ? 118 : 66);
  rule();
  if (summary.offer) {
    await row("Subtotal", money(summary.offer.subtotal));
    await row(summary.offer.code, "- " + money(summary.offer.discount));
  }
  await row("Order total", money(summary.total), true);
  if (checkout) {
    await row("Demo payment", methodLabels[checkout.method]);
    if (checkout.kitchen) await row("Kitchen note - " + checkout.kitchen);
    if (checkout.delivery) await row("Delivery note - " + checkout.delivery);
  }
  const bytes = await pdf.save();
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
  );
  link.download = "order-" + o.order_id + ".pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
