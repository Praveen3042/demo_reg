import fs from 'fs';
import path from 'path';
import ModbusRTU from 'modbus-serial';

const LOG_FOLDER = path.join('.', 'logs');
if (!fs.existsSync(LOG_FOLDER)) fs.mkdirSync(LOG_FOLDER);

export function writeCSV(ip, port, reg, value) {
  const safeIp = ip.replace(/\./g, '_');
  const filename = path.join(LOG_FOLDER, `${safeIp}_${port}.csv`);
  const exists = fs.existsSync(filename);
  const line = `${new Date().toISOString()},${ip},${port},${reg},${value}\n`;
  if (!exists) fs.writeFileSync(filename, 'Timestamp,IP,Port,Register,Value\n');
  fs.appendFileSync(filename, line);
}

export async function readModbusDevice(host, port, registers) {
  const client = new ModbusRTU();
  host = host.trim();

  try {
    await client.connectTCP(host, { port });
    let output = `[${host}] Connected ✔\n`;

    for (const reg of registers) {
      try {
        const data = await client.readInputRegisters(reg, 2);
        const buf = Buffer.alloc(4);
        buf.writeUInt16BE(data.data[0], 0);
        buf.writeUInt16BE(data.data[1], 2);
        const val = buf.readFloatBE(0);

        writeCSV(host, port, reg, val);
        output += `[${host}] Reg ${reg} → ${val}\n`;
      } catch (err) {
        output += `[${host}] Error reading reg ${reg}: ${err}\n`;
      }
    }

    client.close();
    output += `[${host}] Disconnected\n`;
    return output;

  } catch (err) {
    return `[${host}] Connection Failed ❌: ${err}`;
  }
}
