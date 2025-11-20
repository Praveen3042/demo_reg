import express from 'express';
import fs from 'fs';
import path from 'path';
import cors from 'cors';
import { readModbusDevice } from './modbusReader.js';

const app = express();
app.use(express.json());
app.use(cors());

const DEVICES_FILE = path.join('.', 'devices.json');
const pollingIntervals = {}; // per-device polling

// --- Load devices safely ---
function loadDevices() {
  if (!fs.existsSync(DEVICES_FILE)) return [];
  try {
    const data = fs.readFileSync(DEVICES_FILE, 'utf-8');
    return data ? JSON.parse(data) : [];
  } catch (err) {
    console.error("Error reading devices.json:", err);
    return [];
  }
}

function saveDevices(devices) {
  fs.writeFileSync(DEVICES_FILE, JSON.stringify(devices, null, 2));
}

function validateDevice(ip, port, registers) {
  if (!ip || !port || !registers) return false;
  if (typeof ip !== 'string') return false;
  if (!Number.isInteger(port)) return false;
  if (!Array.isArray(registers) || !registers.every(r => Number.isInteger(r))) return false;
  return true;
}

// --- API ---
app.get('/devices', (req, res) => res.json(loadDevices()));

app.post('/devices', (req, res) => {
  const ip = req.body.ip?.trim();
  const port = parseInt(req.body.port);
  const registers = req.body.registers;

  if (!validateDevice(ip, port, registers))
    return res.status(400).json({ error: 'Invalid device' });

  const devices = loadDevices();
  devices.push({ ip, port, registers });
  saveDevices(devices);
  res.json({ success: true });
});

app.delete('/devices/:index', (req, res) => {
  const devices = loadDevices();
  const idx = parseInt(req.params.index);
  if (idx < 0 || idx >= devices.length) return res.status(404).json({ error: 'Device not found' });
  devices.splice(idx, 1);
  saveDevices(devices);
  res.json({ success: true });
});

app.get('/read/:index', async (req, res) => {
  const devices = loadDevices();
  const idx = parseInt(req.params.index);
  const dev = devices[idx];
  if (!dev) return res.status(404).send('Device not found');

  try {
    const output = await readModbusDevice(dev.ip.trim(), dev.port, dev.registers);
    res.send(output);
  } catch (err) {
    res.status(500).send(`[${dev.ip}] Connection Failed ❌: ${err}`);
  }
});

// --- Start/Stop polling per device ---
app.post('/start/:index', (req, res) => {
  const devices = loadDevices();
  const idx = parseInt(req.params.index);
  const dev = devices[idx];
  if (!dev) return res.status(404).json({ error: 'Device not found' });

  if (pollingIntervals[idx]) return res.json({ message: 'Polling already running' });

  pollingIntervals[idx] = setInterval(async () => {
    try {
      const output = await readModbusDevice(dev.ip.trim(), dev.port, dev.registers);
      console.log(output);
    } catch (err) {
      console.error(`[${dev.ip}] Polling error: ${err}`);
    }
  }, 5000);

  res.json({ message: `Polling started for ${dev.ip}` });
});

app.post('/stop/:index', (req, res) => {
  const idx = parseInt(req.params.index);
  if (pollingIntervals[idx]) {
    clearInterval(pollingIntervals[idx]);
    delete pollingIntervals[idx];
    res.json({ message: `Polling stopped for device ${idx}` });
  } else {
    res.json({ message: 'No polling running for this device' });
  }
});

// --- Start server ---
const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Backend running on port ${PORT}`));
