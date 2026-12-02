const DEFAULT_BRIDGE_URL = import.meta.env.VITE_PRINTER_BRIDGE_URL || 'http://127.0.0.1:9100';
const DEFAULT_BRIDGE_TOKEN = import.meta.env.VITE_PRINTER_BRIDGE_TOKEN || 'mandapampro-local-bridge-dev';

export async function checkLocalPrinterStatus(bridgeUrl = DEFAULT_BRIDGE_URL) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${bridgeUrl.replace(/\/$/, '')}/status`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { connected: false };
    const data = await res.json();
    return { connected: true, ...data };
  } catch {
    return { connected: false };
  }
}

export async function sendTestPrintLocal(mandapamName, bridgeUrl = DEFAULT_BRIDGE_URL) {
  const res = await fetch(`${bridgeUrl.replace(/\/$/, '')}/test`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Bridge-Token': DEFAULT_BRIDGE_TOKEN,
    },
    body: JSON.stringify({ mandapamName }),
  });
  return res.json();
}
