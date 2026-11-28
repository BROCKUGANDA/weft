-- WEFT development seed data. No credentials or secret material.
--
-- Run AFTER services/core-api/migrations/*.sql (see README.md). Every insert is
-- idempotent (ON CONFLICT DO NOTHING) and wrapped in a DO block that emits a
-- NOTICE and continues if the target table/column does not exist yet. This
-- keeps the seed safe to run while other workstreams are still adding schema.
--
-- All identifiers use the canonical prefixed ULID format from
-- packages/shared-types/src/ids.ts (org_, wsp_, agt_, mtpl_). Connector catalog
-- entries are keyed by provider slug, not by an invented id prefix.

-- Development organization and workspace ------------------------------------
DO $weft_seed$
BEGIN
  INSERT INTO organizations (id, name, slug, settings, created_at)
  VALUES (
    'org_9H0S4QQM0GVRCA4GHNV17JZ3NY',
    'WEFT Development',
    'weft-dev',
    '{"defaultExecutionLevel":"observe","defaultRunMode":"simulation","retentionDays":30,"requireApprovalForLevel":{"execute":true},"allowedProviders":[],"emergencyStopActive":false}'::jsonb,
    now()
  )
  ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN undefined_table OR undefined_column OR not_null_violation OR check_violation THEN
  RAISE NOTICE 'skipped organizations seed (expected schema not present)';
END
$weft_seed$;

DO $weft_seed$
BEGIN
  INSERT INTO workspaces (id, organization_id, name, slug, created_at)
  VALUES (
    'wsp_BV7XWV3NHEWS4R7GB1BFYKHZBN',
    'org_9H0S4QQM0GVRCA4GHNV17JZ3NY',
    'Sandbox',
    'sandbox',
    now()
  )
  ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN undefined_table OR undefined_column OR not_null_violation OR check_violation THEN
  RAISE NOTICE 'skipped workspaces seed (expected schema not present)';
END
$weft_seed$;

-- The 12 canonical agent role templates from AGENT_ROLE_TEMPLATES -----------
DO $weft_seed$
BEGIN
  INSERT INTO agent_templates (id, name, role, role_title, description, config, version, published, author, source, content_hash)
  VALUES
    ('agt_E4D2KZFN1CYTX6BH6DVWNN3V0B', 'Researcher', 'research', 'Research Agent', 'Gathers and cites source material.', '{"role":"research","defaultExecutionLevel":"observe"}'::jsonb, 1, true, 'weft', 'weft_builtin', '085a2e9ece95cba2849b9dc1690961e795bc65059a89dc22478b7d606cb96f01'),
    ('agt_GDM6B3VPJA0VNNFH0SA9CPPPP2', 'Analyst', 'analysis', 'Analysis Agent', 'Structural and quantitative analysis.', '{"role":"analysis","defaultExecutionLevel":"observe"}'::jsonb, 1, true, 'weft', 'weft_builtin', '60a0c01fa6a1a9760f01cc03c468d96d312e2a9ffb0bcfe8603c56d6364c591a'),
    ('agt_JPTA378P282WD3KHV5TQ3Q8JCR', 'Verifier', 'verification', 'Verification Agent', 'Checks claims against recorded evidence.', '{"role":"verification","defaultExecutionLevel":"review"}'::jsonb, 1, true, 'weft', 'weft_builtin', '02257398d5f5b306485692518063d95bb8f1816c4884cf3e7263fa779d098dca'),
    ('agt_MZ1EVBMQK63W6HQJNHA4TSTE1F', 'Extractor', 'extraction', 'Extraction Agent', 'Converts unstructured input into schemas.', '{"role":"extraction","defaultExecutionLevel":"prepare"}'::jsonb, 1, true, 'weft', 'weft_builtin', '25f45c4a6c0e24b77fdf8724fc9ce12baaca16936a27257697a1e44f5901f1ab'),
    ('agt_Q88KKF0Q335XYZTJGXSHHTDAQ5', 'Planner', 'planning', 'Planning Agent', 'Decomposes objectives into ordered steps.', '{"role":"planning","defaultExecutionLevel":"prepare"}'::jsonb, 1, true, 'weft', 'weft_builtin', '5a1a89a482d68c32f0f7c15a9837d63c09d9f9b96fee9acb12d14041bf1130e9'),
    ('agt_SHEQBKCRM17YQDYJA99Z8VZ5CW', 'Monitor', 'monitoring', 'Monitoring Agent', 'Watches runs and reports deviations.', '{"role":"monitoring","defaultExecutionLevel":"observe"}'::jsonb, 1, true, 'weft', 'weft_builtin', '8377dc774c855de4cbb3ae6194e3174e13e56031cde9cd391c4603609568827f'),
    ('agt_VTNV3QSR4Z8ZFW2J5MRCZXH12J', 'Security Investigator', 'security_investigation', 'Security Agent', 'Investigates security-relevant evidence.', '{"role":"security_investigation","defaultExecutionLevel":"review"}'::jsonb, 1, true, 'weft', 'weft_builtin', '1f813ec674a4d003eae6f230ceb717b57fafbc78ca945a90787efdc7e16a6da2'),
    ('agt_X3VZVV5SNXA08A6KZ08SPY4XQ9', 'Code Reviewer', 'code_review', 'Code Review Agent', 'Reviews changes and records findings.', '{"role":"code_review","defaultExecutionLevel":"review"}'::jsonb, 1, true, 'weft', 'weft_builtin', '3537b04181dbd65ef21ab822a43c2949a079588cf96aaf71e11bd2bfec76c366'),
    ('agt_ZC24JYHS5VC10RAKTCR7DZPSDZ', 'Knowledge Agent', 'knowledge', 'Knowledge Agent', 'Answers from authorized context sources.', '{"role":"knowledge","defaultExecutionLevel":"observe"}'::jsonb, 1, true, 'weft', 'weft_builtin', '708a7a3657637c723dfb50006200de4ae3d7686f38273dea218100e16abce756'),
    ('agt_2N88A2XTPSE2S6DKMR7M418M2P', 'Reporter', 'reporting', 'Reporting Agent', 'Produces grounded human-readable reports.', '{"role":"reporting","defaultExecutionLevel":"prepare"}'::jsonb, 1, true, 'weft', 'weft_builtin', '5a36a75fd0db14401559c04ff102774210c9687ff06a45497e468488ee38a8da'),
    ('agt_4YFC26AT6QF3HMHKF4Q1V2VGRC', 'Router', 'routing', 'Routing Agent', 'Routes work to the appropriate capability.', '{"role":"routing","defaultExecutionLevel":"prepare"}'::jsonb, 1, true, 'weft', 'weft_builtin', '7ac6851626aca79cd89235991462279e549d689efa0c9d657c8e3e0ca600f241'),
    ('agt_67NGTAPVQNH393NM9G7FJ3DCD2', 'Custom', 'custom', 'Custom Agent', 'Blank configuration for a new role.', '{"role":"custom","defaultExecutionLevel":"observe"}'::jsonb, 1, true, 'weft', 'weft_builtin', 'c7045006e284a50fb1e9276bb79fa7b97667fca51f9f42c2cb470d774048094e')
  ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN undefined_table OR undefined_column OR not_null_violation OR check_violation THEN
  RAISE NOTICE 'skipped agent_templates seed (expected schema not present)';
END
$weft_seed$;

-- Ten development mission templates ----------------------------------------
DO $weft_seed$
BEGIN
  INSERT INTO mission_templates (id, name, description, config, created_at)
  VALUES
    ('mtpl_8GWNJE2V7KK42HSM4WPW95Z83S', 'Market research brief', 'Research a market and produce a cited brief.', '{"objective":"Research {topic} and produce a cited brief","desiredOutputs":["brief","source list"],"riskProfile":"low"}'::jsonb, now()),
    ('mtpl_AS3SAJEWRHM5TZXMY86906J3RF', 'Competitor landscape', 'Compare competitors on a fixed rubric.', '{"objective":"Compare {competitors} on {rubric}","desiredOutputs":["comparison matrix"],"riskProfile":"low"}'::jsonb, now()),
    ('mtpl_D29X2PTW8FP6KD0MSKNQQ74ZE6', 'Incident triage', 'Classify and summarize an incident report.', '{"objective":"Triage {incident} using authorized sources","desiredOutputs":["triage report"],"riskProfile":"medium"}'::jsonb, now()),
    ('mtpl_FBG1TT7XRCR7BV4NKZ54E9PV3W', 'Document review', 'Review documents against a checklist.', '{"objective":"Review {documents} against {checklist}","desiredOutputs":["findings"],"riskProfile":"low"}'::jsonb, now()),
    ('mtpl_HNP5JYKX9AS84A8NEBNH5A9PSK', 'Data quality audit', 'Detect inconsistencies in a dataset.', '{"objective":"Audit {dataset} for quality issues","desiredOutputs":["issue list"],"riskProfile":"low"}'::jsonb, now()),
    ('mtpl_KYXA92ZYS8V9WRCN8Q4ZWBVJE9', 'Feedback synthesis', 'Synthesize customer feedback into themes.', '{"objective":"Synthesize {feedback} into themes","desiredOutputs":["theme summary"],"riskProfile":"low"}'::jsonb, now()),
    ('mtpl_N73E16BYA6XAN6GN33MCKDDE40', 'Security posture review', 'Review configuration against a security baseline.', '{"objective":"Review {system} against {baseline}","desiredOutputs":["gap list"],"riskProfile":"high"}'::jsonb, now()),
    ('mtpl_RGAJSARZT4ZBDMKPXF4SAEZASP', 'Onboarding knowledge pack', 'Build an onboarding pack from approved sources.', '{"objective":"Build an onboarding pack for {role}","desiredOutputs":["pack","citation index"],"riskProfile":"low"}'::jsonb, now()),
    ('mtpl_TSGPHD4ZB20B62QPRVK71FJ5FD', 'Quarterly report preparation', 'Prepare a quarterly report from recorded data.', '{"objective":"Prepare the {quarter} report from {sources}","desiredOutputs":["report"],"riskProfile":"medium"}'::jsonb, now()),
    ('mtpl_W2QV9HG0V02CYHVPJ73MRH4143', 'Product launch plan', 'Plan a launch with dependencies and gates.', '{"objective":"Plan the launch of {product}","desiredOutputs":["plan","dependency graph"],"riskProfile":"medium"}'::jsonb, now())
  ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN undefined_table OR undefined_column OR not_null_violation OR check_violation THEN
  RAISE NOTICE 'skipped mission_templates seed (expected schema not present)';
END
$weft_seed$;

-- Connector catalog. Metadata only: no credentials, tokens or secrets. ------
DO $weft_seed$
BEGIN
  INSERT INTO connector_catalog (catalog_key, provider, display_name, category, auth_kind, required_execution_level, metadata)
  VALUES
    ('github', 'github', 'GitHub', 'developer_tools', 'oauth2', 'review', '{"scopes":["repo:read"]}'::jsonb),
    ('gitlab', 'gitlab', 'GitLab', 'developer_tools', 'oauth2', 'review', '{"scopes":["read_api"]}'::jsonb),
    ('slack', 'slack', 'Slack', 'communication', 'oauth2', 'prepare', '{"scopes":["channels:read"]}'::jsonb),
    ('notion', 'notion', 'Notion', 'research', 'oauth2', 'observe', '{"scopes":["read"]}'::jsonb),
    ('linear', 'linear', 'Linear', 'developer_tools', 'oauth2', 'review', '{"scopes":["read"]}'::jsonb),
    ('jira', 'jira', 'Jira', 'developer_tools', 'service_account', 'review', '{"scopes":["read:jira-work"]}'::jsonb),
    ('postgres', 'postgres', 'PostgreSQL', 'data', 'none', 'observe', '{"note":"localhost-only development connector"}'::jsonb),
    ('s3', 's3', 'S3-compatible object storage', 'data', 'service_account', 'prepare', '{"provider":"minio"}'::jsonb),
    ('google_drive', 'google_drive', 'Google Drive', 'research', 'oauth2', 'observe', '{"scopes":["drive.readonly"]}'::jsonb),
    ('webhook', 'webhook', 'Outbound webhook', 'communication', 'api_key', 'execute', '{"scopes":[]}'::jsonb),
    ('openai', 'openai', 'OpenAI', 'model_provider', 'api_key', 'observe', '{"scopes":[]}'::jsonb),
    ('anthropic', 'anthropic', 'Anthropic', 'model_provider', 'api_key', 'observe', '{"scopes":[]}'::jsonb),
    ('http_api', 'http_api', 'Generic HTTP API', 'research', 'api_key', 'observe', '{"scopes":[]}'::jsonb),
    ('filesystem', 'filesystem', 'Local filesystem (sandboxed)', 'data', 'none', 'prepare', '{"note":"sandbox only"}'::jsonb)
  ON CONFLICT (catalog_key) DO NOTHING;
EXCEPTION WHEN undefined_table OR undefined_column OR not_null_violation OR check_violation THEN
  RAISE NOTICE 'skipped connector_catalog seed (expected schema not present)';
END
$weft_seed$;

SELECT 'WEFT development seed complete' AS status;
