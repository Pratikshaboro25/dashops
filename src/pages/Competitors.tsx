import { AS_OF, CITIES } from '@/data/assumptions'
import { COMPETITORS, sourceById } from '@/data/sourced'
import { ExportButton, LayerTag, Note, PageHeader, SourceLinks } from '@/components/shared'
import { Badge } from '@/components/ui/badge'
import { Card, CardHeader } from '@/components/ui/card'
import { Table, Td, Th } from '@/components/ui/table'
import { monthsBetween } from '@/lib/confidence'
import { formatDate } from '@/lib/utils'

const DIMENSIONS = [
  { key: 'deliveryPromise', label: 'Delivery promise' },
  { key: 'coverage', label: 'Coverage' },
  { key: 'fulfilmentModel', label: 'Fulfilment model' },
  { key: 'assortment', label: 'Assortment' },
  { key: 'experience', label: 'Customer experience' },
] as const

/** A source is flagged when it is over 12 months old or has no visible date. */
function staleness(ids: string[]) {
  const dates = ids.map((id) => sourceById(id)?.reportedDate ?? null)
  if (dates.some((d) => d === null)) return 'Date not shown on page'
  const old = dates.some((d) => (monthsBetween(d!, AS_OF) ?? 0) > 12)
  return old ? 'Over 12 months old' : null
}

export default function Competitors() {
  return (
    <>
      <PageHeader
        title="Competitor intelligence"
        description="Fashion quick-commerce players compared on public information only. Anything not found in a source is marked as not sourced, not guessed."
        actions={
          <ExportButton
            filename="dashops-competitors.csv"
            rows={() =>
              COMPETITORS.map((c) => ({
                player: c.player,
                delivery_promise: c.deliveryPromise,
                coverage: c.coverage,
                fulfilment_model: c.fulfilmentModel,
                assortment: c.assortment,
                experience: c.experience,
                sources: c.sourceIds.map((id) => sourceById(id)?.url).join(' '),
                accessed: AS_OF,
              }))
            }
          />
        }
      />
      <Card>
        <CardHeader title="Comparison" description={`All sources accessed ${formatDate(AS_OF)}.`} action={<LayerTag kind="sourced" />} />
        <Table>
          <thead>
            <tr>
              <Th>Player</Th>
              {DIMENSIONS.map((d) => (
                <Th key={d.key}>{d.label}</Th>
              ))}
              <Th>Sources</Th>
            </tr>
          </thead>
          <tbody>
            {COMPETITORS.map((c) => {
              const flag = staleness(c.sourceIds)
              return (
                <tr key={c.player}>
                  <Td className="font-medium">{c.player}</Td>
                  {DIMENSIONS.map((d) => (
                    <Td key={d.key} className={`text-xs ${c[d.key] === 'Not sourced' ? 'text-ink-faint' : ''}`}>
                      {c[d.key]}
                    </Td>
                  ))}
                  <Td>
                    <SourceLinks ids={c.sourceIds} />
                    {flag && (
                      <Badge tone="warn" className="mt-1">
                        {flag}
                      </Badge>
                    )}
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      </Card>

      <Card className="mt-4">
        <CardHeader title="Presence by city" description="Players reported live (●) or planned (○) in each city. Feeds the competitor signals shown on the expansion page." />
        <Table>
          <thead>
            <tr>
              <Th>Player</Th>
              {CITIES.map((c) => (
                <Th key={c.id} className="text-center">
                  {c.name}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {COMPETITORS.map((p) => (
              <tr key={p.player}>
                <Td className="font-medium">{p.player}</Td>
                {CITIES.map((c) => (
                  <Td key={c.id} className="text-center text-brand">
                    {p.cities.includes(c.id) ? '●' : p.plannedCities.includes(c.id) ? '○' : <span className="text-ink-faint">–</span>}
                  </Td>
                ))}
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Note className="mt-4">
        Quick-commerce coverage changes fast. Snitch's planned expansion and Myntra M-Now's footprint come from 2025 reports and may be out of date.
        Check each source again before using these figures in a decision.
      </Note>
    </>
  )
}
