'use client';

import Link from 'next/link';
import { Glyph } from '@/components/glyph/Glyph';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Toolbar } from '@/components/ui/Toolbar';
import { SearchInput } from '@/components/ui/Pagination';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { useAgentTemplates, useConnectorCatalog } from '@/lib/api/queries';
import { useListControls } from '@/lib/use-list-controls';
import { SearchInput } from '@/components/ui/Pagination';
import { titleCase } from '@/lib/format';

export default function MarketplacePage() {
  const templates = useAgentTemplates();
  const catalog = useConnectorCatalog();

  const list = useListControls(templates.data?.data, {
    searchFields: [(t) => t.name, (t) => t.description],
    initialSortKey: 'name',
    sorts: [{ key: 'name', label: 'Name', accessor: (t) => t.name }],
  });

  const connectorList = useListControls(catalog.data?.data, {
    searchFields: [(c) => c.displayName, (c) => c.description],
    initialSortKey: 'name',
    sorts: [{ key: 'name', label: 'Name', accessor: (c) => c.displayName }],
  });

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display type-heading-1 text-text-primary">Marketplace</h1>
        <p className="type-body text-text-secondary">
          Published agent templates and the connector catalog. Installing a template creates a draft
          agent you configure before anything runs.
        </p>
      </header>

      <section aria-label="Agent templates">
        <h2 className="mb-3 flex items-center gap-2 type-heading-2 text-text-primary">
          <Glyph name="agents/research" size={17} />
          Agent templates
        </h2>
        <DataBoundary
          sectionName="Agent templates"
          state={queryState(templates, (page) => page.data.length === 0)}
          empty={
            <EmptyState
              glyph="systems/tool"
              title="No templates published"
              explanation="Templates seed new agents with proven configuration. Publish one from your registry to share it."
            />
          }
        >
          <>
            <Toolbar search={<SearchInput label="templates" value={list.search} onChange={list.setSearch} placeholder="Search templates…" />} />
            <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {list.rows.map((template) => (
                <Card key={template.id}>
                  <CardHeader
                    title={template.name}
                    glyph="agents/research"
                    subtitle={template.description}
                    actions={<Badge glyph="governance/policy">{template.role.replace(/_/g, ' ')}</Badge>}
                  />
                  <CardBody className="flex items-center justify-between gap-2">
                    <span className="type-caption text-text-tertiary">
                      by {template.author} · v{template.version}
                    </span>
                    <Button size="sm" variant="secondary" glyph="workflow/merge">
                      <Link href="/agents" className="contents">
                        Use template
                      </Link>
                    </Button>
                  </CardBody>
                </Card>
              ))}
            </div>
          </>
        </DataBoundary>
      </section>

      <section aria-label="Connector catalog">
        <h2 className="mb-3 flex items-center gap-2 type-heading-2 text-text-primary">
          <Glyph name="systems/connector" size={17} />
          Connector catalog
        </h2>
        <DataBoundary
          sectionName="Connector catalog"
          state={queryState(catalog, (page) => page.data.length === 0)}
          empty={
            <EmptyState
              glyph="systems/connector"
              title="Catalog unavailable"
              explanation="The connector catalog comes from the API. Connect providers from the Connector Hall once the backend is reachable."
            />
          }
        >
          <>
            <Toolbar search={<SearchInput label="connectors" value={connectorList.search} onChange={connectorList.setSearch} placeholder="Search providers…" />} />
            <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {connectorList.rows.map((entry) => (
                <Card key={entry.provider}>
                  <CardHeader
                    title={entry.displayName}
                    glyph="systems/connector"
                    subtitle={entry.description}
                    actions={<Badge glyph="governance/permission">{titleCase(entry.category)}</Badge>}
                  />
                  <CardBody>
                    <p className="type-caption text-text-tertiary">
                      Auth: {entry.authKinds.join(', ')}
                      {entry.scopes.length > 0 ? ` · scopes: ${entry.scopes.join(', ')}` : ''}
                    </p>
                    <Button size="sm" variant="secondary" className="mt-2" glyph="systems/connector">
                      <Link href="/connectors" className="contents">
                        Connect in Connector Hall
                      </Link>
                    </Button>
                  </CardBody>
                </Card>
              ))}
            </div>
          </>
        </DataBoundary>
      </section>
    </div>
  );
}
