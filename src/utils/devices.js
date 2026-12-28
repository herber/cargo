// Screens for device mode, and connections and conditions to try a page in.
const iphone =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const ipad = iphone.replace('iPhone; CPU iPhone OS', 'iPad; CPU OS');
const android =
  'Mozilla/5.0 (Linux; Android 15; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36';

const devices = [
  { name: 'iPhone SE', width: 375, height: 667, dpr: 2, mobile: true, agent: iphone },
  { name: 'iPhone 16', width: 393, height: 852, dpr: 3, mobile: true, agent: iphone },
  { name: 'iPhone 16 Pro Max', width: 440, height: 956, dpr: 3, mobile: true, agent: iphone },
  { name: 'Pixel 9', width: 412, height: 923, dpr: 2.625, mobile: true, agent: android },
  { name: 'Galaxy S24', width: 360, height: 780, dpr: 3, mobile: true, agent: android },
  { name: 'iPad mini', width: 744, height: 1133, dpr: 2, mobile: true, agent: ipad },
  { name: 'iPad Air', width: 820, height: 1180, dpr: 2, mobile: true, agent: ipad },
  { name: 'Laptop', width: 1366, height: 768, dpr: 1, mobile: false, agent: '' },
  { name: 'Full HD', width: 1920, height: 1080, dpr: 1, mobile: false, agent: '' }
];

// Latency in milliseconds, speed in bytes per second.
const networks = {
  offline: { name: 'Offline', offline: true, latency: 0, down: 0, up: 0 },
  slow3g: { name: 'Slow 3G', latency: 2000, down: 50000, up: 50000 },
  fast3g: { name: 'Fast 3G', latency: 560, down: 180000, up: 84000 },
  slow4g: { name: 'Slow 4G', latency: 150, down: 200000, up: 90000 }
};

const visions = {
  blurredVision: 'Blurred vision',
  deuteranopia: 'No green (deuteranopia)',
  protanopia: 'No red (protanopia)',
  tritanopia: 'No blue (tritanopia)',
  achromatopsia: 'No color (achromatopsia)'
};

module.exports = { devices, networks, visions };
