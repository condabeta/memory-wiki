// Keep the structured logger quiet during test runs unless explicitly enabled.
process.env.LOG_LEVEL = process.env.LOG_LEVEL ?? 'error';
