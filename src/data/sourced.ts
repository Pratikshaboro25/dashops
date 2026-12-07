// LAYER 1: SOURCED FACTS
// Only claims that appear in the linked public pages. Accessed 7 Dec 2026.
// Nothing here has been confirmed by COYU. Re-check before an interview.
import type { CityId, CityPresence, Source } from './types'

const ACCESSED = '2026-12-07'

export const SOURCES: Source[] = [
  {
    id: 'coyu-appstore',
    publisher: 'Apple App Store',
    title: 'COYU app listing',
    url: 'https://apps.apple.com/ee/app/coyu/id6748540217',
    reportedDate: null,
    accessedDate: ACCESSED,
  },
  {
    id: 'apparel-resources-delhi',
    publisher: 'Apparel Resources',
    title: "Women's premium fashion brand Coyu opens first store in Delhi",
    url: 'https://apparelresources.com/business-news/retail/womens-premium-fashion-brand-coyu-first-store-delhi/',
    reportedDate: '2024-11-27',
    accessedDate: ACCESSED,
  },
  {
    id: 'dfu-gurugram',
    publisher: 'DFU Publications',
    title: 'Coyu to open flagship store in Gurugram',
    url: 'https://dfupublications.com/ar/news/apparel/coyu-to-open-flagship-store-in-gurugram',
    reportedDate: '2025-02-21',
    accessedDate: ACCESSED,
  },
  {
    id: 'indiaretailing-coyu',
    publisher: 'India Retailing',
    title: "Mohit Gupta's multi-brand lifestyle platform Coyu to be the Zomato of fashion",
    url: 'https://indiaretailing.com/2025/03/05/mohit-guptas-multi-brand-lifestyle-platform-coyu-to-be-the-zomato-of-fashion',
    reportedDate: '2025-03-05', // from the URL; the page itself shows no date
    accessedDate: ACCESSED,
  },
  {
    id: 'inc42-mnow',
    publisher: 'Inc42',
    title: 'Myntra expands quick delivery service M-Now to Delhi NCR & Mumbai',
    url: 'https://inc42.com/buzz/myntra-expands-quick-delivery-service-m-now-to-delhi-ncr-mumbai',
    reportedDate: '2025-06-20',
    accessedDate: ACCESSED,
  },
  {
    id: 'outlook-snitch',
    publisher: 'Outlook Business',
    title: 'Snitch launches 60-minute apparel delivery pilot in Bengaluru',
    url: 'https://www.outlookbusiness.com/amp/story/start-up/news/snitch-launches-60-minute-apparel-delivery-pilot-in-bengaluru-targets-national-rollout-by-2026',
    reportedDate: '2025-10-29',
    accessedDate: ACCESSED,
  },
  {
    id: 'afaqs-newme',
    publisher: 'afaqs!',
    title: 'NEWME launches 60-minute delivery service in Bengaluru',
    url: 'https://www.afaqs.com/news/mktg/newme-launches-60-minute-delivery-service-in-bengaluru-9310272',
    reportedDate: '2025-05-27',
    accessedDate: ACCESSED,
  },
  {
    id: 'wire-quickeee',
    publisher: 'The Wire (PTI PR)',
    title: 'Quickeee brings apparel, footwear and accessories to your doorstep in 60 minutes',
    url: 'https://m.thewire.in/article/ptiprnews/quickeee-brings-apparel-footwear-and-accessories-to-your-doorstep-in-just-60-minutes',
    reportedDate: '2026-09-02',
    accessedDate: ACCESSED,
  },
]

export const sourceById = (id: string) => SOURCES.find((s) => s.id === id)

// City presence as reported publicly. 60-minute delivery is reported only for Delhi NCR (app listing); not confirmed first-hand anywhere.
export const SEED_PRESENCE: CityPresence[] = [
  {
    city: 'delhi',
    retail: 'Yes',
    standardDelivery: 'Yes',
    dash60: 'Yes',
    tryAtHome: 'Yes',
    status: 'Reported',
    dashStatus: 'Reported', // app listing says 60-minute delivery in Delhi-NCR; not checked first-hand
    checkedDate: ACCESSED,
    sourceIds: ['coyu-appstore', 'apparel-resources-delhi', 'dfu-gurugram'],
    note: 'Stores in Delhi and Gurugram. App listing reports 60-minute delivery in Delhi-NCR; a 2024 article reported 90-minute delivery and in-home trials.',
  },
  {
    city: 'mumbai',
    retail: 'Yes',
    standardDelivery: 'Unknown',
    dash60: 'Unknown',
    tryAtHome: 'Unknown',
    status: 'Reported',
    dashStatus: 'Unverified',
    checkedDate: ACCESSED,
    sourceIds: ['coyu-appstore'],
    note: 'Store presence listed in the app description.',
  },
  {
    city: 'bengaluru',
    retail: 'Yes',
    standardDelivery: 'Unknown',
    dash60: 'Unknown',
    tryAtHome: 'Unknown',
    status: 'Reported',
    dashStatus: 'Unverified',
    checkedDate: ACCESSED,
    sourceIds: ['coyu-appstore'],
    note: 'Store presence listed in the app description.',
  },
  {
    city: 'hyderabad',
    retail: 'No evidence',
    standardDelivery: 'Unknown',
    dash60: 'Unknown',
    tryAtHome: 'Unknown',
    status: 'Unverified',
    dashStatus: 'Unverified',
    checkedDate: ACCESSED,
    sourceIds: [],
    note: 'No public evidence found in searches on 7 Dec 2026. Not proof of absence.',
  },
  {
    city: 'pune',
    retail: 'No evidence',
    standardDelivery: 'Unknown',
    dash60: 'Unknown',
    tryAtHome: 'Unknown',
    status: 'Unverified',
    dashStatus: 'Unverified',
    checkedDate: ACCESSED,
    sourceIds: [],
    note: 'No public evidence found in searches on 7 Dec 2026. Not proof of absence.',
  },
  {
    city: 'kolkata',
    retail: 'No evidence',
    standardDelivery: 'Unknown',
    dash60: 'Unknown',
    tryAtHome: 'Unknown',
    status: 'Unverified',
    dashStatus: 'Unverified',
    checkedDate: ACCESSED,
    sourceIds: [],
    note: 'No public evidence found in searches on 7 Dec 2026. Not proof of absence.',
  },
]

export interface CompetitorFact {
  player: string
  deliveryPromise: string
  coverage: string
  fulfilmentModel: string
  assortment: string
  experience: string
  cities: CityId[] // cities where the player is reported live or planned
  plannedCities: CityId[]
  sourceIds: string[]
}

const NS = 'Not sourced'

export const COMPETITORS: CompetitorFact[] = [
  {
    player: 'COYU Dash',
    deliveryPromise: '60 min in Delhi-NCR (current app listing); earlier listing versions said 90 min',
    coverage: 'Stores in Delhi, Gurugram, Mumbai, Bengaluru. 60-min delivery reported only for Delhi-NCR',
    fulfilmentModel: NS,
    assortment: "Curated premium women's fashion; 50+ national and international labels (Mar 2025)",
    experience: 'Try-at-home, personal styling, weekly drops',
    cities: ['delhi', 'mumbai', 'bengaluru'],
    plannedCities: [],
    sourceIds: ['coyu-appstore', 'apparel-resources-delhi', 'indiaretailing-coyu'],
  },
  {
    player: 'Myntra M-Now',
    deliveryPromise: 'Two-hour delivery (June 2025 report)',
    coverage: 'Bengaluru, Delhi NCR, Mumbai',
    fulfilmentModel: '40+ dark stores, about 25,000 products each',
    assortment: 'Multi-brand, incl. Marks & Spencer, Snitch, Pantaloons, Decathlon, YSL',
    experience: NS,
    cities: ['bengaluru', 'delhi', 'mumbai'],
    plannedCities: [],
    sourceIds: ['inc42-mnow'],
  },
  {
    player: 'Snitch',
    deliveryPromise: '60 min (pilot)',
    coverage: 'Bengaluru pilot',
    fulfilmentModel: 'Stores used as fulfilment hubs',
    assortment: "Men's fashion",
    experience: NS,
    cities: ['bengaluru'],
    plannedCities: ['delhi', 'mumbai', 'hyderabad'],
    sourceIds: ['outlook-snitch'],
  },
  {
    player: 'NEWME Zip',
    deliveryPromise: '60 min Bengaluru; 90 min Delhi NCR pilot',
    coverage: 'Bengaluru, Delhi NCR',
    fulfilmentModel: 'Dark stores',
    assortment: '1,500+ styles available for rapid delivery',
    experience: NS,
    cities: ['bengaluru', 'delhi'],
    plannedCities: [],
    sourceIds: ['afaqs-newme'],
  },
  {
    player: 'Quickeee',
    deliveryPromise: '60 min',
    coverage: 'Mumbai only (Sep 2026)',
    fulfilmentModel: 'Hyperlocal dark stores',
    assortment: 'Apparel, footwear and accessories',
    experience: NS,
    cities: ['mumbai'],
    plannedCities: [],
    sourceIds: ['wire-quickeee'],
  },
]
