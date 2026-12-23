// Writes DashOps' simulated data to data/synthetic/ for the SQL layer. Run: npm run export:synthetic
import { writeFileSync } from 'node:fs'
import { buildSyntheticTables } from '../src/ml/syntheticExport'

const t = buildSyntheticTables()
writeFileSync('data/synthetic/daily_ops.csv', t.dailyOpsCsv)
writeFileSync('data/synthetic/cities.csv', t.citiesCsv)
writeFileSync('data/synthetic/reference_kpis_30d.json', t.referenceJson)
console.log(`Wrote ${t.rowCount} daily ops rows to data/synthetic/`)
