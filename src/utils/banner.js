// Terminal styling colors
const c = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  magenta: '\x1b[35m',
};

const WIDTH = 62;
// eslint-disable-next-line no-control-regex
const visibleLength = (text) => text.replace(/\x1b\[[0-9;]*m/g, '').length;

// Pads a line to the box width using its *visible* length, so colors never break the border.
function row(content = '') {
  const pad = Math.max(0, WIDTH - visibleLength(content));
  return `${c.cyan}  ║${c.reset}${content}${' '.repeat(pad)}${c.cyan}║${c.reset}`;
}

function printServerBanner({ port = 5000, connectedAt = null, env = 'development' } = {}) {
  const serverTime = connectedAt ? new Date(connectedAt).toLocaleTimeString() : 'Active';
  const base = `http://localhost:${port}`;
  const line = '═'.repeat(WIDTH);
  const label = (text) => `${c.bold}${text}${c.reset}`;
  const dot = `${c.green}●${c.reset}`;

  const lines = [
    `${c.cyan}  ╔${line}╗${c.reset}`,
    row(),
    row(`   ${c.magenta}${c.bold}⚡ V I S T O R A   A P I${c.reset}   ${c.dim}(Fastify)${c.reset}`),
    row(`   ${c.dim}Property Rental & Booking Engine${c.reset}`),
    row(),
    `${c.cyan}  ╠${line}╣${c.reset}`,
    row(),
    row(`   ${dot} ${label('API URL:')}       ${c.yellow}${base}${c.reset}`),
    row(`   ${dot} ${label('Swagger Docs:')}  ${c.yellow}${base}/docs${c.reset}`),
    row(`   ${dot} ${label('PostgreSQL:')}    Connected ${c.green}(at ${serverTime})${c.reset}`),
    row(`   ${dot} ${label('Environment:')}   ${env}`),
    row(),
    row(`   ${label('Mounted Modules:')}`),
    row(
      `     ${c.dim}├──${c.reset} 🔐 Auth        ${c.dim}->${c.reset} ${c.yellow}/api/auth${c.reset}`,
    ),
    row(
      `     ${c.dim}├──${c.reset} 🏡 Properties  ${c.dim}->${c.reset} ${c.yellow}/api/properties${c.reset}`,
    ),
    row(
      `     ${c.dim}├──${c.reset} 🛡️  Admin       ${c.dim}->${c.reset} ${c.yellow}/api/admin${c.reset}`,
    ),
    row(
      `     ${c.dim}├──${c.reset} 📖 Docs        ${c.dim}->${c.reset} ${c.yellow}/docs${c.reset}`,
    ),
    row(
      `     ${c.dim}└──${c.reset} 🩺 Health      ${c.dim}->${c.reset} ${c.yellow}/health${c.reset}`,
    ),
    row(),
    `${c.cyan}  ╚${line}╝${c.reset}`,
  ];

  console.log(`\n${lines.join('\n')}\n`);
}

module.exports = {
  printServerBanner,
};
