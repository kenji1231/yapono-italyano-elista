import { BarcodeFormat, EncodeHintType, QRCodeWriter } from '@zxing/library';

export function makePrintQr(target: string) {
  const matrix = new QRCodeWriter().encode(target, BarcodeFormat.QR_CODE, 0, 0, new Map<EncodeHintType, string | number>([
    [EncodeHintType.MARGIN, 4], [EncodeHintType.ERROR_CORRECTION, 'M'],
  ]));
  const size = matrix.getWidth();
  let commands = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size;) {
      if (!matrix.get(x, y)) { x++; continue; }
      const start = x++;
      while (x < size && matrix.get(x, y)) x++;
      const count = x - start;
      commands += `M${start} ${y}h${count}v1h-${count}z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="46mm" height="46mm" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><title>QR на меню</title><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path fill="#000" d="${commands}"/></svg>`;
}
