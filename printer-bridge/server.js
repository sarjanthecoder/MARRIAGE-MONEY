import express from 'express';
import cors from 'cors';
import net from 'net';
import dotenv from 'dotenv';
import { buildEscPosBuffer } from './escposBuilder.js';

dotenv.config();

const PORT = Number(process.env.BRIDGE_PORT || 9100);
const AUTH_TOKEN = process.env.BRIDGE_AUTH_TOKEN || 'mandapampro-local-bridge-dev';
const PRINTER_MODE = process.env.PRINTER_MODE || 'virtual'; // 'virtual' | 'network'
const PRINTER_HOST = process.env.PRINTER_HOST || '192.168.1.200';
const PRINTER_PORT = Number(process.env.PRINTER_PORT || 9100);
const PAPER_WIDTH_MM = Number(process.env.PRINTER_PAPER_WIDTH_MM || 80);
const DEVICE_NAME = process.env.PRINTER_DEVICE_NAME || 'Mandapam Counter Thermal Printer';

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Deduplicated print job queue & local history
const processedJobs = new Map();
const printHistory = [];

function checkBridgeToken(req, res, next) {
  const token = req.headers['x-bridge-token'] || req.query.token;
  if (AUTH_TOKEN && token !== AUTH_TOKEN) {
    return res.status(401).json({ success: false, error: 'Unauthorized printer bridge token' });
  }
  return next();
}

function sendToNetworkEscPos(buffer) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    socket.setTimeout(4000);
    socket.connect(PRINTER_PORT, PRINTER_HOST, () => {
      socket.write(buffer, () => {
        socket.end();
        resolve({ transport: 'tcp_escpos', host: PRINTER_HOST, port: PRINTER_PORT, bytes: buffer.length });
      });
    });
    socket.on('timeout', () => {
      socket.destroy();
      reject(new Error(`Thermal printer TCP timeout at ${PRINTER_HOST}:${PRINTER_PORT}`));
    });
    socket.on('error', (err) => {
      reject(new Error(`Thermal printer connection error: ${err.message}`));
    });
  });
}

app.get('/status', (_req, res) => {
  res.json({
    success: true,
    connected: true,
    deviceName: DEVICE_NAME,
    mode: PRINTER_MODE,
    paperWidthMm: PAPER_WIDTH_MM,
    queuedOrPrintedCount: printHistory.length,
    uptimeSeconds: Math.round(process.uptime()),
  });
});

app.post('/test', checkBridgeToken, async (req, res) => {
  const mandapamName = req.body?.mandapamName || 'MandapamPro Test';
  const testPayload = {
    paperWidthMm: PAPER_WIDTH_MM,
    header: { mandapamName, eventName: 'PRINTER CONNECTION TEST' },
    lines: [
      'MANDAPAMPRO',
      mandapamName,
      'Thermal Printer Bridge Connected',
      `Width: ${PAPER_WIDTH_MM}mm | Mode: ${PRINTER_MODE}`,
      `Time: ${new Date().toLocaleString('en-IN')}`,
      'உங்கள் அன்பான மொய் பெறப்பட்டது. மிக்க நன்றி!',
    ],
  };

  try {
    const raw = buildEscPosBuffer(testPayload);
    if (PRINTER_MODE === 'network') {
      await sendToNetworkEscPos(raw);
    } else {
      console.log('\n[THERMAL PRINTER TEST OUTPUT]\n' + testPayload.lines.join('\n') + '\n');
    }
    res.json({ success: true, deviceName: DEVICE_NAME, bytes: raw.length, mode: PRINTER_MODE });
  } catch (err) {
    res.status(503).json({ success: false, error: err.message });
  }
});

app.post('/print', checkBridgeToken, async (req, res) => {
  const { jobId, receiptNumber, payload } = req.body || {};
  if (!jobId || !payload) {
    return res.status(400).json({ success: false, error: 'jobId and payload are required' });
  }

  // Idempotency: do not physically double-print the same unique print job ID
  if (processedJobs.has(jobId)) {
    return res.json({ success: true, duplicateJobIgnored: true, record: processedJobs.get(jobId) });
  }

  try {
    const rawBuffer = buildEscPosBuffer({ ...payload, paperWidthMm: payload.paperWidthMm || PAPER_WIDTH_MM });
    let transportResult = { transport: 'virtual_spool', bytes: rawBuffer.length };

    if (PRINTER_MODE === 'network') {
      transportResult = await sendToNetworkEscPos(rawBuffer);
    } else {
      console.log(`\n========== THERMAL RECEIPT (${receiptNumber || jobId}) ==========`);
      console.log(payload.plainText || (payload.lines || []).join('\n'));
      console.log('====================================================\n');
    }

    const record = {
      jobId,
      receiptNumber,
      printedAt: new Date().toISOString(),
      isDuplicate: Boolean(payload.isDuplicate),
      requiresRasterizedUnicode: Boolean(payload.requiresRasterizedUnicode),
      ...transportResult,
    };

    processedJobs.set(jobId, record);
    printHistory.unshift(record);
    if (printHistory.length > 200) printHistory.pop();

    return res.json({ success: true, ...record });
  } catch (err) {
    return res.status(503).json({ success: false, jobId, error: err.message });
  }
});

app.get('/history', checkBridgeToken, (_req, res) => {
  res.json({ success: true, history: printHistory });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`MandapamPro Thermal Printer Bridge running at http://127.0.0.1:${PORT} (mode: ${PRINTER_MODE}, width: ${PAPER_WIDTH_MM}mm)`);
});
