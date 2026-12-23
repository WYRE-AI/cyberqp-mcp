import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.js';
import { logger } from './utils/logger.js';
import { normalizeRegion } from './region.js';

// Validate CYBERQP_REGION (optional, 'us' or 'eu', default 'us') at startup.
try {
  normalizeRegion(process.env.CYBERQP_REGION);
} catch {
  logger.error('Refusing to start: CYBERQP_REGION is set to an unsupported value. Use "us" or "eu".');
  process.exit(1);
}

const server = createServer();
const transport = new StdioServerTransport();
await server.connect(transport);
logger.info('CyberQP MCP server started (stdio)');
