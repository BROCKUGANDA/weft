import type { ConnectorCapability, ConnectorCategory } from '@weft/shared-types';

/**
 * The connector catalog: every provider WEFT can connect to, as data.
 * Each entry declares its capabilities (tool id, input/output JSON schema,
 * required execution level, risk). Secrets are never part of the catalog.
 */
export interface ConnectorCatalogEntry {
  provider: string;
  displayName: string;
  category: ConnectorCategory;
  auth: {
    kind: 'oauth2' | 'api_key' | 'service_account' | 'none';
    scopes: string[];
    docsUrl: string;
  };
  requiresCredential: boolean;
  /** Optional unauthenticated GET endpoint used by `ConnectorsService.test` to prove reachability. */
  probeUrl?: string;
  rateLimit?: { requestsPerMinute: number; burst: number };
  capabilities: ConnectorCapability[];
}

const object = (properties: Record<string, unknown>, required: string[] = []): Record<string, unknown> => ({
  type: 'object',
  properties,
  ...(required.length ? { required } : {}),
});

const stringOut = (description: string): Record<string, unknown> => ({
  type: 'object',
  properties: { result: { type: 'string', description } },
});

export const CONNECTOR_CATALOG: readonly ConnectorCatalogEntry[] = [
  {
    provider: 'github',
    displayName: 'GitHub',
    category: 'developer_tools',
    auth: { kind: 'api_key', scopes: ['repo:read', 'repo:write'], docsUrl: 'https://docs.github.com/rest' },
    requiresCredential: true,
    probeUrl: 'https://api.github.com/',
    rateLimit: { requestsPerMinute: 60, burst: 20 },
    capabilities: [
      {
        toolId: 'github.search_code',
        description: 'Search code across repositories the credential can read.',
        inputSchema: object({ query: { type: 'string' } }, ['query']),
        outputSchema: stringOut('Matching code locations'),
        requiredExecutionLevel: 'observe',
        risk: 'none',
        supportsScopes: ['repo:read'],
      },
      {
        toolId: 'github.list_prs',
        description: 'List pull requests for a repository.',
        inputSchema: object({ repository: { type: 'string' }, state: { type: 'string', enum: ['open', 'closed', 'all'] } }, ['repository']),
        outputSchema: stringOut('Pull request summaries'),
        requiredExecutionLevel: 'observe',
        risk: 'none',
        supportsScopes: ['repo:read'],
      },
      {
        toolId: 'github.create_issue',
        description: 'Create an issue in a repository.',
        inputSchema: object({ repository: { type: 'string' }, title: { type: 'string' }, body: { type: 'string' } }, ['repository', 'title']),
        outputSchema: stringOut('Created issue reference'),
        requiredExecutionLevel: 'execute',
        risk: 'medium',
        supportsScopes: ['repo:write'],
      },
      {
        toolId: 'github.merge_pr',
        description: 'Merge an open pull request.',
        inputSchema: object({ repository: { type: 'string' }, pullNumber: { type: 'integer' } }, ['repository', 'pullNumber']),
        outputSchema: stringOut('Merge result'),
        requiredExecutionLevel: 'execute',
        risk: 'high',
        supportsScopes: ['repo:write'],
      },
    ],
  },
  {
    provider: 'gitlab',
    displayName: 'GitLab',
    category: 'developer_tools',
    auth: { kind: 'api_key', scopes: ['read_api', 'write_api'], docsUrl: 'https://docs.gitlab.com/ee/api/' },
    requiresCredential: true,
    probeUrl: 'https://gitlab.com/api/v4/',
    rateLimit: { requestsPerMinute: 60, burst: 20 },
    capabilities: [
      {
        toolId: 'gitlab.list_merge_requests',
        description: 'List merge requests for a project.',
        inputSchema: object({ project: { type: 'string' }, state: { type: 'string', enum: ['opened', 'merged', 'closed'] } }, ['project']),
        outputSchema: stringOut('Merge request summaries'),
        requiredExecutionLevel: 'observe',
        risk: 'none',
        supportsScopes: ['read_api'],
      },
      {
        toolId: 'gitlab.create_note',
        description: 'Comment on a merge request or issue.',
        inputSchema: object({ project: { type: 'string' }, targetType: { type: 'string', enum: ['merge_request', 'issue'] }, targetId: { type: 'integer' }, body: { type: 'string' } }, ['project', 'targetType', 'targetId', 'body']),
        outputSchema: stringOut('Created note reference'),
        requiredExecutionLevel: 'execute',
        risk: 'medium',
        supportsScopes: ['write_api'],
      },
    ],
  },
  {
    provider: 'generic-git',
    displayName: 'Generic Git (self-hosted)',
    category: 'developer_tools',
    auth: { kind: 'none', scopes: [], docsUrl: 'https://git-scm.com/docs' },
    requiresCredential: false,
    capabilities: [
      {
        toolId: 'git.read_file',
        description: 'Read a file from a git repository at a ref.',
        inputSchema: object({ repositoryUrl: { type: 'string' }, path: { type: 'string' }, ref: { type: 'string' } }, ['repositoryUrl', 'path']),
        outputSchema: stringOut('File contents'),
        requiredExecutionLevel: 'observe',
        risk: 'none',
        supportsScopes: [],
      },
    ],
  },
  {
    provider: 'slack',
    displayName: 'Slack',
    category: 'communication',
    auth: { kind: 'oauth2', scopes: ['chat:write', 'channels:read'], docsUrl: 'https://api.slack.com/docs' },
    requiresCredential: true,
    rateLimit: { requestsPerMinute: 30, burst: 10 },
    capabilities: [
      {
        toolId: 'slack.read_channels',
        description: 'List channels visible to the integration.',
        inputSchema: object({}),
        outputSchema: stringOut('Channel list'),
        requiredExecutionLevel: 'observe',
        risk: 'none',
        supportsScopes: ['channels:read'],
      },
      {
        toolId: 'slack.post_message',
        description: 'Post a message to a channel (requires approval).',
        inputSchema: object({ channel: { type: 'string' }, text: { type: 'string' } }, ['channel', 'text']),
        outputSchema: stringOut('Message reference'),
        requiredExecutionLevel: 'execute',
        risk: 'medium',
        supportsScopes: ['chat:write'],
      },
    ],
  },
  {
    provider: 'microsoft-teams',
    displayName: 'Microsoft Teams',
    category: 'communication',
    auth: { kind: 'oauth2', scopes: ['ChannelMessage.Send', 'Team.ReadBasic.All'], docsUrl: 'https://learn.microsoft.com/graph' },
    requiresCredential: true,
    capabilities: [
      {
        toolId: 'teams.post_message',
        description: 'Post a message to a Teams channel.',
        inputSchema: object({ teamId: { type: 'string' }, channelId: { type: 'string' }, text: { type: 'string' } }, ['teamId', 'channelId', 'text']),
        outputSchema: stringOut('Message reference'),
        requiredExecutionLevel: 'execute',
        risk: 'medium',
        supportsScopes: ['ChannelMessage.Send'],
      },
    ],
  },
  {
    provider: 'email',
    displayName: 'Email (SMTP/Graph providers)',
    category: 'communication',
    auth: { kind: 'api_key', scopes: ['smtp:send'], docsUrl: 'https://tools.ietf.org/html/rfc5321' },
    requiresCredential: true,
    capabilities: [
      {
        toolId: 'email.draft',
        description: 'Draft an email without sending.',
        inputSchema: object({ to: { type: 'string' }, subject: { type: 'string' }, body: { type: 'string' } }, ['to', 'subject']),
        outputSchema: stringOut('Draft reference'),
        requiredExecutionLevel: 'prepare',
        risk: 'low',
        supportsScopes: ['smtp:send'],
      },
      {
        toolId: 'email.send',
        description: 'Send an email (requires approval).',
        inputSchema: object({ to: { type: 'string' }, subject: { type: 'string' }, body: { type: 'string' } }, ['to', 'subject', 'body']),
        outputSchema: stringOut('Send receipt'),
        requiredExecutionLevel: 'execute',
        risk: 'high',
        supportsScopes: ['smtp:send'],
      },
    ],
  },
  {
    provider: 'postgresql',
    displayName: 'PostgreSQL',
    category: 'data',
    auth: { kind: 'service_account', scopes: ['db:read'], docsUrl: 'https://www.postgresql.org/docs/' },
    requiresCredential: true,
    capabilities: [
      {
        toolId: 'postgres.query',
        description: 'Run a read-only SQL query against the configured database.',
        inputSchema: object({ sql: { type: 'string' }, maxRows: { type: 'integer' } }, ['sql']),
        outputSchema: stringOut('Query result rows'),
        requiredExecutionLevel: 'review',
        risk: 'medium',
        supportsScopes: ['db:read'],
      },
    ],
  },
  {
    provider: 'rest-api',
    displayName: 'REST API (generic HTTP)',
    category: 'data',
    auth: { kind: 'api_key', scopes: ['http:call'], docsUrl: 'https://developer.mozilla.org/docs/Web/HTTP' },
    requiresCredential: false,
    capabilities: [
      {
        toolId: 'rest_api.call',
        description: 'Call an HTTP endpoint.',
        inputSchema: object({ url: { type: 'string' }, method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH'] }, body: { type: 'object' } }, ['url', 'method']),
        outputSchema: stringOut('HTTP response body'),
        requiredExecutionLevel: 'review',
        risk: 'medium',
        supportsScopes: ['http:call'],
      },
    ],
  },
  {
    provider: 'webhooks',
    displayName: 'Webhooks',
    category: 'data',
    auth: { kind: 'none', scopes: [], docsUrl: 'https://developer.mozilla.org/docs/Web/HTTP' },
    requiresCredential: false,
    capabilities: [
      {
        toolId: 'webhook.call',
        description: 'Deliver a payload to a registered webhook URL.',
        inputSchema: object({ url: { type: 'string' }, payload: { type: 'object' } }, ['url', 'payload']),
        outputSchema: stringOut('Delivery receipt'),
        requiredExecutionLevel: 'review',
        risk: 'low',
        supportsScopes: [],
      },
    ],
  },
  {
    provider: 'object-storage',
    displayName: 'Object Storage (S3-compatible)',
    category: 'data',
    auth: { kind: 'api_key', scopes: ['storage:read', 'storage:write'], docsUrl: 'https://docs.aws.amazon.com/s3/' },
    requiresCredential: true,
    capabilities: [
      {
        toolId: 'object_storage.read',
        description: 'Read an object from storage.',
        inputSchema: object({ bucket: { type: 'string' }, key: { type: 'string' } }, ['bucket', 'key']),
        outputSchema: stringOut('Object content reference'),
        requiredExecutionLevel: 'observe',
        risk: 'none',
        supportsScopes: ['storage:read'],
      },
      {
        toolId: 'object_storage.write',
        description: 'Write an object to storage.',
        inputSchema: object({ bucket: { type: 'string' }, key: { type: 'string' }, content: { type: 'string' } }, ['bucket', 'key', 'content']),
        outputSchema: stringOut('Write receipt'),
        requiredExecutionLevel: 'execute',
        risk: 'medium',
        supportsScopes: ['storage:write'],
      },
    ],
  },
  {
    provider: 'csv-import',
    displayName: 'CSV Import',
    category: 'data',
    auth: { kind: 'none', scopes: [], docsUrl: 'https://tools.ietf.org/html/rfc4180' },
    requiresCredential: false,
    capabilities: [
      {
        toolId: 'csv.import',
        description: 'Parse a CSV payload into rows.',
        inputSchema: object({ csv: { type: 'string' }, delimiter: { type: 'string' } }, ['csv']),
        outputSchema: stringOut('Parsed rows'),
        requiredExecutionLevel: 'observe',
        risk: 'none',
        supportsScopes: [],
      },
    ],
  },
  {
    provider: 'json-import',
    displayName: 'JSON Import',
    category: 'data',
    auth: { kind: 'none', scopes: [], docsUrl: 'https://www.rfc-editor.org/rfc/rfc8259' },
    requiresCredential: false,
    capabilities: [
      {
        toolId: 'json.import',
        description: 'Parse and validate a JSON document.',
        inputSchema: object({ json: { type: 'string' } }, ['json']),
        outputSchema: stringOut('Parsed document'),
        requiredExecutionLevel: 'observe',
        risk: 'none',
        supportsScopes: [],
      },
    ],
  },
  {
    provider: 'web-search',
    displayName: 'Web Search Providers',
    category: 'research',
    auth: { kind: 'api_key', scopes: ['search:query'], docsUrl: 'https://developer.mozilla.org/' },
    requiresCredential: true,
    capabilities: [
      {
        toolId: 'web.search',
        description: 'Search public web sources.',
        inputSchema: object({ query: { type: 'string' }, maxResults: { type: 'integer' } }, ['query']),
        outputSchema: stringOut('Search result list'),
        requiredExecutionLevel: 'observe',
        risk: 'none',
        supportsScopes: ['search:query'],
      },
    ],
  },
  {
    provider: 'document-retrieval',
    displayName: 'Document Retrieval',
    category: 'research',
    auth: { kind: 'none', scopes: [], docsUrl: 'https://weft.dev/docs/context' },
    requiresCredential: false,
    capabilities: [
      {
        toolId: 'document.retrieve',
        description: 'Retrieve chunks from the workspace context store.',
        inputSchema: object({ query: { type: 'string' }, maxChunks: { type: 'integer' } }, ['query']),
        outputSchema: stringOut('Retrieved chunks with citations'),
        requiredExecutionLevel: 'observe',
        risk: 'none',
        supportsScopes: [],
      },
    ],
  },
  {
    provider: 'knowledge-base',
    displayName: 'Knowledge Base',
    category: 'research',
    auth: { kind: 'none', scopes: [], docsUrl: 'https://weft.dev/docs/memory' },
    requiresCredential: false,
    capabilities: [
      {
        toolId: 'knowledge.query',
        description: 'Query validated organizational memory.',
        inputSchema: object({ query: { type: 'string' }, scope: { type: 'string', enum: ['mission', 'run', 'agent', 'organization', 'approved_reusable'] } }, ['query']),
        outputSchema: stringOut('Memory records'),
        requiredExecutionLevel: 'observe',
        risk: 'none',
        supportsScopes: [],
      },
    ],
  },
  {
    provider: 'openai',
    displayName: 'OpenAI',
    category: 'model_provider',
    auth: { kind: 'api_key', scopes: ['models:invoke'], docsUrl: 'https://platform.openai.com/docs' },
    requiresCredential: true,
    capabilities: [
      {
        toolId: 'openai.complete',
        description: 'Invoke a chat completion with the configured model.',
        inputSchema: object({ model: { type: 'string' }, prompt: { type: 'string' }, temperature: { type: 'number' } }, ['model', 'prompt']),
        outputSchema: stringOut('Completion text and usage'),
        requiredExecutionLevel: 'review',
        risk: 'none',
        supportsScopes: ['models:invoke'],
      },
    ],
  },
];

export function findCatalogEntry(provider: string): ConnectorCatalogEntry | undefined {
  return CONNECTOR_CATALOG.find((entry) => entry.provider === provider);
}

export function findCatalogCapability(toolId: string): { entry: ConnectorCatalogEntry; capability: ConnectorCapability } | undefined {
  for (const entry of CONNECTOR_CATALOG) {
    const capability = entry.capabilities.find((c) => c.toolId === toolId);
    if (capability) return { entry, capability };
  }
  return undefined;
}
