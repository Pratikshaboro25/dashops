import { CITIES } from '@/data/assumptions'
import { SOURCES } from '@/data/sourced'
import type { CityPresence, PresenceValue, VerificationStatus } from '@/data/types'
import { ExportButton, LayerTag, Note, PageHeader, SourceLinks } from '@/components/shared'
import { Badge } from '@/components/ui/badge'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Input, Select } from '@/components/ui/input'
import { Table, Td, Th } from '@/components/ui/table'
import { useModel } from '@/store/useModel'
import { useStore } from '@/store/useStore'
import { DASH_LABEL, dashState } from '@/lib/presence'

const VALUES: PresenceValue[] = ['Yes', 'No evidence', 'Unknown']
const STATUSES: VerificationStatus[] = ['Verified', 'Reported', 'Unverified']
const FIELDS: { key: keyof Pick<CityPresence, 'retail' | 'standardDelivery' | 'dash60' | 'tryAtHome'>; label: string }[] = [
  { key: 'retail', label: 'Retail stores' },
  { key: 'standardDelivery', label: 'Standard delivery' },
  { key: 'dash60', label: '60-min Dash' },
  { key: 'tryAtHome', label: 'Try-at-home' },
]

export default function Markets() {
  const presence = useStore((s) => s.presence)
  const setPresence = useStore((s) => s.setPresence)
  const model = useModel()

  return (
    <>
      <PageHeader
        title="Market presence"
        description="What is publicly known about COYU in each city. Retail presence decides whether a city is treated as an existing market or an expansion candidate. 60-minute delivery is tracked separately: it is reported for Delhi NCR only and not confirmed first-hand anywhere."
        actions={
          <ExportButton
            filename="dashops-market-presence.csv"
            rows={() =>
              presence.map((p) => ({
                city: CITIES.find((c) => c.id === p.city)?.name,
                retail: p.retail,
                standard_delivery: p.standardDelivery,
                dash_60: p.dash60,
                try_at_home: p.tryAtHome,
                retail_status: p.status,
                dash_status: p.dashStatus,
                dash_delivery: DASH_LABEL[dashState(p)],
                last_checked: p.checkedDate ?? '',
                sources: p.sourceIds.map((id) => SOURCES.find((s) => s.id === id)?.url).join(' '),
                note: p.note,
              }))
            }
          />
        }
      />
      <Card>
        <CardHeader title="Presence tracker" description="Edit a field after you verify it. Changing retail presence moves the city between tracks across the whole app." action={<LayerTag kind="sourced" />} />
        <Table>
          <thead>
            <tr>
              <Th>City</Th>
              <Th>Track</Th>
              {FIELDS.map((f) => (
                <Th key={f.key}>{f.label}</Th>
              ))}
              <Th>Retail status</Th>
              <Th>Dash status</Th>
              <Th>Dash delivery</Th>
              <Th>Last checked</Th>
              <Th>Sources</Th>
            </tr>
          </thead>
          <tbody>
            {presence.map((p) => {
              const city = model.cities.find((c) => c.id === p.city)!
              return (
                <tr key={p.city}>
                  <Td>
                    <div className="font-medium">{city.name}</div>
                    <div className="mt-0.5 w-[220px] text-xs text-ink-muted">{p.note}</div>
                  </Td>
                  <Td>
                    <Badge tone={city.track === 'existing' ? 'good' : 'brand'}>{city.track === 'existing' ? 'Existing retail' : 'Candidate'}</Badge>
                  </Td>
                  {FIELDS.map((f) => (
                    <Td key={f.key}>
                      <Select
                        value={p[f.key]}
                        onChange={(e) => setPresence(p.city, { [f.key]: e.target.value as PresenceValue })}
                        aria-label={`${city.name} ${f.label}`}
                      >
                        {VALUES.map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </Select>
                    </Td>
                  ))}
                  <Td>
                    <Select value={p.status} onChange={(e) => setPresence(p.city, { status: e.target.value as VerificationStatus })} aria-label={`${city.name} retail status`}>
                      {STATUSES.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </Select>
                  </Td>
                  <Td>
                    <Select value={p.dashStatus} onChange={(e) => setPresence(p.city, { dashStatus: e.target.value as VerificationStatus })} aria-label={`${city.name} Dash status`}>
                      {STATUSES.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </Select>
                  </Td>
                  <Td>
                    {(() => {
                      const st = dashState(p)
                      const tone = st === 'confirmed' ? 'good' : st === 'reported' ? 'warn' : st === 'claimed' ? 'bad' : 'neutral'
                      return <Badge tone={tone}>{DASH_LABEL[st]}</Badge>
                    })()}
                  </Td>
                  <Td>
                    <Input
                      type="date"
                      className="w-36"
                      value={p.checkedDate ?? ''}
                      onChange={(e) => setPresence(p.city, { checkedDate: e.target.value || null })}
                      aria-label={`${city.name} last checked`}
                    />
                  </Td>
                  <Td>
                    <SourceLinks ids={p.sourceIds} />
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Table>
        <CardBody className="space-y-2">
          <Note>
            Retail presence and 60-minute Dash delivery are verified separately. A city counts as a <b>confirmed Dash market</b> only when
            60-min Dash is "Yes" and its Dash status is <b>Verified</b> (checked first-hand, for example by ordering with a local pincode).{' '}
            <b>Reported</b> = stated in a public source. <b>Unverified</b> = no evidence either way. "No evidence" means nothing turned up in searches on 7 Dec 2026, which
            is not proof of absence.
          </Note>
          <Note>
            Operations data for existing cities is simulated: no real COYU operating data is used. Every operations view is labelled this
            way.
          </Note>
        </CardBody>
      </Card>
    </>
  )
}
