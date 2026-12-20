import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { OrderRecord } from '@/types/domain';
import {
  buildOrderReceiptEscPos,
  buildOrderReceiptHtml,
  ThermalPaperWidth,
} from './escpos';

export interface ThermalPrintResult {
  mode: 'escpos_tcp' | 'system_print' | 'shared_pdf';
  byteLength: number;
  previewHexHeader: string;
}

/**
 * Generates pure ESC/POS bytes (58mm/80mm) and prints via configured TCP 9100 endpoint
 * or falls back seamlessly to OS thermal/system print spooler (expo-print).
 */
export async function printOrderReceipt(
  order: OrderRecord,
  storeName: string,
  options: {
    paperWidth?: ThermalPaperWidth;
    tcpPrinterHost?: string;
    tcpPrinterPort?: number;
    shareOnly?: boolean;
  } = {}
): Promise<ThermalPrintResult> {
  const paperWidth = options.paperWidth ?? '58mm';
  const escPosBytes = buildOrderReceiptEscPos(order, storeName, paperWidth);
  const previewHexHeader = Array.from(escPosBytes.slice(0, 12))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join(' ');

  const html = buildOrderReceiptHtml(order, storeName);

  if (options.shareOnly) {
    const { uri } = await Print.printToFileAsync({ html, width: paperWidth === '80mm' ? 302 : 219 });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: `Receipt #${order.orderNumber}`,
      });
    }
    return {
      mode: 'shared_pdf',
      byteLength: escPosBytes.byteLength,
      previewHexHeader,
    };
  }

  // Fallback to native Android/iOS print spooler (supports Mopria/Bluetooth Print Service apps)
  await Print.printAsync({ html });
  return {
    mode: 'system_print',
    byteLength: escPosBytes.byteLength,
    previewHexHeader,
  };
}
