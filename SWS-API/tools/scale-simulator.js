// Weighbridge indicator simulator for tests (instead of Hercules): a TCP server per scale sending, 4 times a second,
// the frame of the real indicators read by frmMain.si_DataReceived and services/scaleService.js:
//   STX "+00" <6-digit weight> ETX     e.g. \x02+00037300\x03 = 37,300 kg
//
// Usage:  npm run scale-sim                 (ports 20000 and 30000 = SWS_SCALE_TCPIP_1 / _2 of SWSConfigure)
//         node tools/scale-simulator.js 21000 31000
// Commands typed in the console (Enter):
//   1 37300   weight of scale 1        2 0      scale 2 empty
//   auto      trucks drive on and off by themselves (default)
//   q         quit
const net = require('net');
const readline = require('readline');

const ports = process.argv.slice(2).map(Number).filter(Boolean);
const scales = (ports.length ? ports : [20000, 30000]).map((port, i) => ({ id: i + 1, port, weight: 0, auto: true, clients: new Set() }));

const frame = (weight) => `\x02+00${String(Math.max(0, Math.min(999999, Math.round(weight)))).padStart(6, '0')}\x03`;
const round10 = (n) => Math.max(0, Math.round(n / 10) * 10);

for (const s of scales) {
  const server = net.createServer((socket) => {
    s.clients.add(socket);
    console.log(`[cân ${s.id}] client ${socket.remoteAddress}:${socket.remotePort} kết nối (${s.clients.size})`);
    socket.on('close', () => { s.clients.delete(socket); console.log(`[cân ${s.id}] client ngắt (${s.clients.size})`); });
    socket.on('error', () => {});
  });
  server.on('error', (err) => {
    console.error(`[cân ${s.id}] không mở được cổng ${s.port}: ${err.code === 'EADDRINUSE' ? 'cổng đang được dùng (đóng Hercules trước)' : err.message}`);
    process.exit(1);
  });
  server.listen(s.port, () => console.log(`[cân ${s.id}] đang phát trên cổng ${s.port}`));

  // Automatic trucks: empty -> driving on (moving weight) -> stable 20 s -> driving off.
  let phase = 'empty';
  let phaseEnd = Date.now() + 3000 + s.id * 4000;
  let target = 0;
  setInterval(() => {
    if (s.auto) {
      const now = Date.now();
      if (now >= phaseEnd) {
        if (phase === 'empty') { phase = 'driving'; target = round10(12000 + Math.random() * 30000); phaseEnd = now + 3000; }
        else if (phase === 'driving') { phase = 'stable'; s.weight = target; phaseEnd = now + 20000; }
        else if (phase === 'stable') { phase = 'leaving'; phaseEnd = now + 2500; }
        else { phase = 'empty'; s.weight = 0; phaseEnd = now + 6000; }
      }
      if (phase === 'driving') s.weight = round10(target * (0.6 + Math.random() * 0.45));
      if (phase === 'leaving') s.weight = round10(s.weight * (0.3 + Math.random() * 0.4));
    }
    const data = frame(s.weight);
    for (const c of s.clients) c.write(data, 'latin1');
  }, 250);
}

const rl = readline.createInterface({ input: process.stdin });
console.log('Lệnh: "1 37300" (đặt số cân 1), "2 0", "auto", "q"');
rl.on('line', (line) => {
  const text = line.trim().toLowerCase();
  if (text === 'q') process.exit(0);
  if (text === 'auto') { scales.forEach((s) => { s.auto = true; }); console.log('Tự động: xe lên / xuống cân'); return; }
  const m = /^(\d)\s+(\d+)$/.exec(text);
  const s = m && scales.find((x) => x.id === Number(m[1]));
  if (!s) { console.log('Không hiểu lệnh. Ví dụ: 1 37300'); return; }
  s.auto = false;
  s.weight = Number(m[2]);
  console.log(`[cân ${s.id}] = ${s.weight.toLocaleString('vi-VN')} kg (tắt tự động, gõ "auto" để bật lại)`);
});
