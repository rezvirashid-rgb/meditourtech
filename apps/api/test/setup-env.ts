// Loaded by jest before any module is imported (decorators read these at import time).
process.env.AI_PROVIDER = 'simulated';
process.env.OUTBOX_DISPATCH = 'false'; // tests drive the outbox deterministically
process.env.THROTTLE_LIMIT = '100000';
process.env.AUTH_THROTTLE_LIMIT = '100000';
process.env.MIN_PAYOUT_MINOR = '1000';
