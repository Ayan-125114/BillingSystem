import { useEffect, useRef, useState } from 'react';

export default function CameraScannerModal({ onDetected, onClose }) {
  const videoRef = useRef(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('Starting rear camera...');

  useEffect(() => {
    let active = true;
    let stream = null;
    let rafId = null;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera access requires HTTPS (or localhost) in a modern browser.');
        return;
      }

      const HasDetector = typeof window.BarcodeDetector === 'function';
      if (!HasDetector) {
        setError(
          'Live camera barcode detection is supported in Chrome/Edge on Android. On other browsers, use a USB/Bluetooth/Wi-Fi scanner or type the Item Code.'
        );
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setStatus('Point camera at the cloth barcode label...');

        const detector = new window.BarcodeDetector({
          formats: ['code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'qr_code']
        });

        let lastScanAt = 0;
        const scanFrame = async () => {
          if (!active) return;
          const video = videoRef.current;
          const now = Date.now();
          if (video && video.readyState >= 2 && now - lastScanAt > 250) {
            lastScanAt = now;
            try {
              const codes = await detector.detect(video);
              if (codes && codes.length > 0 && codes[0].rawValue) {
                const value = codes[0].rawValue.trim();
                if (value) {
                  onDetected(value);
                  return;
                }
              }
            } catch {
              // Ignore single-frame detection errors
            }
          }
          rafId = requestAnimationFrame(scanFrame);
        };

        rafId = requestAnimationFrame(scanFrame);
      } catch (err) {
        setError(err.message || 'Unable to access camera. Please allow camera permission.');
      }
    }

    startCamera();

    return () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [onDetected]);

  return (
    <div className="modal-overlay no-print" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-card">
        <div className="modal-header">
          <h3>Scan Barcode with Camera</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            &times;
          </button>
        </div>
        <div className="modal-body stack-md">
          {error ? (
            <p className="form-error">{error}</p>
          ) : (
            <>
              <p className="muted tiny" style={{ margin: 0 }}>
                {status}
              </p>
              <video
                ref={videoRef}
                playsInline
                muted
                style={{
                  width: '100%',
                  maxHeight: 320,
                  borderRadius: 10,
                  background: '#0f172a',
                  objectFit: 'cover'
                }}
              />
            </>
          )}
          <div className="field-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
