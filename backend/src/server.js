import env from './config/env.js';
import { dbMode } from './config/firebase.js';
import { getRazorpayCapabilityStatus } from './services/razorpay/client.js';
import app from './app.js';

const server = app.listen(env.port, () => {
  const rzp = getRazorpayCapabilityStatus();
  console.log('');
  console.log('==============================================================');
  console.log('  MANDAPAMPRO — Backend Express Server (Innovation Hacks)');
  console.log(`  URL          : http://localhost:${env.port}/api/health`);
  console.log(`  Database Mode: ${dbMode}`);
  console.log(`  Razorpay Mode: ${rzp.mode} | Configured: ${rzp.configured} | Route: ${rzp.routeEnabled} | Live: ${rzp.livePaymentsEnabled}`);
  console.log('==============================================================');
  console.log('');
});

export default server;
