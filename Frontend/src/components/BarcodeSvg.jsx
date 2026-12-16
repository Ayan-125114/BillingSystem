import { useMemo } from 'react';
import { encodeCode128B } from '../utils/barcodeGenerator';

export default function BarcodeSvg({ value, height = 44 }) {
  const encoded = useMemo(() => {
    try {
      return encodeCode128B(value);
    } catch {
      return { bars: [], totalModules: 0 };
    }
  }, [value]);

  if (!encoded.totalModules) {
    return <span className="muted tiny">Invalid barcode value</span>;
  }

  return (
    <svg
      viewBox={`0 0 ${encoded.totalModules} ${height}`}
      width="100%"
      height={height}
      preserveAspectRatio="none"
      role="img"
      aria-label={`Barcode ${value}`}
      style={{ display: 'block', background: '#fff' }}
    >
      <rect x="0" y="0" width={encoded.totalModules} height={height} fill="#ffffff" />
      {encoded.bars.map((bar, idx) => (
        <rect key={idx} x={bar.x} y={0} width={bar.width} height={height} fill="#000000" />
      ))}
    </svg>
  );
}
