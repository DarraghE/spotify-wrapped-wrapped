import type { Currency } from "./types";

export interface Example {
  id: string;
  label: string;
  vibe: string;
  recipientName: string;
  artists: string[];
  tracks: string[];
  budget: number;
  currency: Currency;
  creativity: number;
  colors: [string, string];
}

/** Deliberately contrasting inputs for a reliable live demo. */
export const EXAMPLES: Example[] = [
  {
    id: "campfire",
    label: "Campfire Cathedral",
    vibe: "Cabin folk, falsetto, woodsmoke",
    recipientName: "Maya",
    artists: ["Bon Iver", "Hozier", "Phoebe Bridgers", "Fleet Foxes", "Sufjan Stevens"],
    tracks: ["Holocene", "Work Song", "Motion Sickness", "Mykonos"],
    budget: 60,
    currency: "GBP",
    creativity: 30,
    colors: ["#d97a3a", "#2f4a32"],
  },
  {
    id: "warehouse",
    label: "4AM Warehouse",
    vibe: "IDM, breakbeat, strobe light",
    recipientName: "Theo",
    artists: ["Aphex Twin", "Bicep", "Four Tet", "Burial", "Jamie xx"],
    tracks: ["Windowlicker", "Glue", "Archangel", "Gosh"],
    budget: 120,
    currency: "GBP",
    creativity: 65,
    colors: ["#3de0ff", "#111111"],
  },
  {
    id: "velvet",
    label: "Smoke & Velvet",
    vibe: "Jazz, neo-soul, late night",
    recipientName: "June",
    artists: ["Nina Simone", "Bill Evans", "D'Angelo", "Erykah Badu", "Miles Davis"],
    tracks: ["Feeling Good", "Waltz for Debby", "Untitled (How Does It Feel)", "So What"],
    budget: 80,
    currency: "USD",
    creativity: 40,
    colors: ["#8a1c2b", "#e8c07a"],
  },
  {
    id: "glitter",
    label: "Glitter Overload",
    vibe: "Hyperpop, chrome, chaos",
    recipientName: "Robin",
    artists: ["Charli xcx", "SOPHIE", "100 gecs", "Caroline Polachek"],
    tracks: ["360", "Immaterial", "money machine", "So Hot You're Hurting My Feelings"],
    budget: 50,
    currency: "USD",
    creativity: 90,
    colors: ["#ff3df0", "#c8ff3d"],
  },
];
