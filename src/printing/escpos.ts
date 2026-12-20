import { OrderRecord } from '@/types/domain';
import { formatShortDateTime } from '@/utils/bd-format';

export type ThermalPaperWidth = '58mm' | '80mm';

const ESC = 0x1b;
const GS = 0x1d;

/**
 * Normalizes UTF-8 text (including BDT Taka symbol) into printer-safe ASCII/CP437 bytes.
 */
export function sanitizeThermalText(input: string): string {
  return input
    .replace(/৳/g, 'BDT ')
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E\n]/g, '?');
}

function encodeAscii(text: string): number[] {
  const safe = sanitizeThermalText(text);
  const bytes: number[] = [];
  for (let i = 0; i < safe.length; i++) {
    bytes.push(safe.charCodeAt(i) & 0x7f);
  }
  return bytes;
}

export class EscPosBuilder {
  private readonly buffer: number[] = [];
  public readonly columns: number;

  constructor(paperWidth: ThermalPaperWidth = '58mm') {
    this.columns = paperWidth === '80mm' ? 48 : 32;
    this.initialize();
  }

  initialize(): this {
    this.buffer.push(ESC, 0x40); // ESC @
    return this;
  }

  align(alignment: 'left' | 'center' | 'right'): this {
    const code = alignment === 'center' ? 1 : alignment === 'right' ? 2 : 0;
    this.buffer.push(ESC, 0x61, code); // ESC a n
    return this;
  }

  bold(enabled: boolean): this {
    this.buffer.push(ESC, 0x45, enabled ? 1 : 0); // ESC E n
    return this;
  }

  textSize(widthMultiplier: 1 | 2, heightMultiplier: 1 | 2): this {
    const w = widthMultiplier === 2 ? 0x10 : 0x00;
    const h = heightMultiplier === 2 ? 0x01 : 0x00;
    this.buffer.push(GS, 0x21, w | h); // GS ! n
    return this;
  }

  textLine(line = ''): this {
    this.buffer.push(...encodeAscii(line), 0x0a);
    return this;
  }

  divider(char = '-'): this {
    return this.textLine(char.repeat(this.columns));
  }

  keyValueRow(left: string, right: string): this {
    const l = sanitizeThermalText(left);
    const r = sanitizeThermalText(right);
    const maxLeft = Math.max(1, this.columns - r.length - 1);
    const clippedLeft = l.length > maxLeft ? l.slice(0, maxLeft) : l;
    const spaces = Math.max(1, this.columns - clippedLeft.length - r.length);
    return this.textLine(`${clippedLeft}${' '.repeat(spaces)}${r}`);
  }

  qrCode(data: string, moduleSize = 5): this {
    const payload = encodeAscii(data);
    const storeLen = payload.length + 3;
    const pL = storeLen & 0xff;
    const pH = (storeLen >> 8) & 0xff;

    // Model 2
    this.buffer.push(GS, 0x28, 0x6b, 4, 0, 49, 65, 50, 0);
    // Module size
    this.buffer.push(GS, 0x28, 0x6b, 3, 0, 49, 67, Math.max(3, Math.min(8, moduleSize)));
    // Error correction M
    this.buffer.push(GS, 0x28, 0x6b, 3, 0, 49, 69, 49);
    // Store data
    this.buffer.push(GS, 0x28, 0x6b, pL, pH, 49, 80, 48, ...payload);
    // Print QR
    this.buffer.push(GS, 0x28, 0x6b, 3, 0, 49, 81, 48);
    this.buffer.push(0x0a);
    return this;
  }

  feed(lines = 3): this {
    this.buffer.push(ESC, 0x64, Math.max(0, Math.min(255, lines))); // ESC d n
    return this;
  }

  cut(partial = true): this {
    this.buffer.push(GS, 0x56, partial ? 1 : 0); // GS V m
    return this;
  }

  kickCashDrawer(): this {
    this.buffer.push(ESC, 0x70, 0, 25, 250); // ESC p m t1 t2
    return this;
  }

  build(): Uint8Array {
    return new Uint8Array(this.buffer);
  }
}

export function buildOrderReceiptEscPos(
  order: OrderRecord,
  storeName: string,
  paperWidth: ThermalPaperWidth = '58mm'
): Uint8Array {
  const b = new EscPosBuilder(paperWidth);
  b.align('center')
    .bold(true)
    .textSize(2, 1)
    .textLine(storeName)
    .textSize(1, 1)
    .bold(false)
    .textLine(`Order #${order.orderNumber}`)
    .textLine(formatShortDateTime(order.createdAt))
    .divider('=');

  b.align('left')
    .bold(true)
    .textLine(`Customer: ${order.customerName}`)
    .bold(false)
    .textLine(`Phone: ${order.customerPhone}`)
    .textLine(`Addr: ${order.shippingAddress}`);

  if (order.courierProvider || order.courierTrackingCode) {
    b.divider('-');
    b.textLine(
      `Courier: ${(order.courierProvider || 'N/A').toUpperCase()} ${order.courierTrackingCode || ''}`.trim()
    );
  }

  b.divider('-');
  for (const item of order.items ?? []) {
    const label = `${item.quantity}x ${item.productName}${item.variantLabel ? ` (${item.variantLabel})` : ''}`;
    b.keyValueRow(label, `BDT ${item.lineTotal.toFixed(0)}`);
  }

  b.divider('-');
  b.keyValueRow('Subtotal', `BDT ${order.subtotal.toFixed(0)}`);
  if (order.discountAmount > 0) {
    b.keyValueRow('Discount', `-BDT ${order.discountAmount.toFixed(0)}`);
  }
  b.keyValueRow('Shipping', `BDT ${order.shippingCost.toFixed(0)}`);
  b.bold(true)
    .textSize(1, 2)
    .keyValueRow('TOTAL', `BDT ${order.total.toFixed(0)}`)
    .textSize(1, 1)
    .bold(false);

  b.keyValueRow('Payment', `${order.paymentMethod.toUpperCase()} (${order.paymentStatus})`);
  if (order.courierTrackingCode) {
    b.align('center').textLine('').qrCode(order.courierTrackingCode, 5);
  }
  b.align('center').textLine('Thank you for shopping with us!').feed(4).cut(true);

  return b.build();
}

export function buildOrderReceiptHtml(order: OrderRecord, storeName: string): string {
  const itemsHtml = (order.items ?? [])
    .map(
      (it) => `
      <tr>
        <td style="padding:4px 0;">${escapeHtml(it.productName)}${
        it.variantLabel ? ` <small>(${escapeHtml(it.variantLabel)})</small>` : ''
      } x${it.quantity}</td>
        <td style="text-align:right;padding:4px 0;">৳${it.lineTotal.toFixed(0)}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      body { font-family: monospace; width: 280px; margin: 0 auto; padding: 12px; color: #111; }
      h2 { margin: 0 0 4px; text-align: center; font-size: 16px; }
      .center { text-align: center; font-size: 12px; }
      hr { border: none; border-top: 1px dashed #444; margin: 8px 0; }
      table { width: 100%; font-size: 12px; border-collapse: collapse; }
      .total { font-weight: bold; font-size: 14px; }
    </style>
  </head>
  <body>
    <h2>${escapeHtml(storeName)}</h2>
    <div class="center">Order #${escapeHtml(order.orderNumber)}<br/>${escapeHtml(
    formatShortDateTime(order.createdAt)
  )}</div>
    <hr/>
    <div style="font-size:12px;">
      <strong>${escapeHtml(order.customerName)}</strong><br/>
      Phone: ${escapeHtml(order.customerPhone)}<br/>
      ${escapeHtml(order.shippingAddress)}
      ${
        order.courierTrackingCode
          ? `<br/><strong>Courier:</strong> ${escapeHtml(
              (order.courierProvider || '').toUpperCase()
            )} (${escapeHtml(order.courierTrackingCode)})`
          : ''
      }
    </div>
    <hr/>
    <table>${itemsHtml}</table>
    <hr/>
    <table>
      <tr><td>Subtotal</td><td style="text-align:right;">৳${order.subtotal.toFixed(0)}</td></tr>
      <tr><td>Discount</td><td style="text-align:right;">-৳${order.discountAmount.toFixed(0)}</td></tr>
      <tr><td>Shipping</td><td style="text-align:right;">৳${order.shippingCost.toFixed(0)}</td></tr>
      <tr class="total"><td>TOTAL</td><td style="text-align:right;">৳${order.total.toFixed(0)}</td></tr>
    </table>
    <div class="center" style="margin-top:10px;">Payment: ${escapeHtml(
      order.paymentMethod.toUpperCase()
    )} (${escapeHtml(order.paymentStatus)})</div>
  </body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
